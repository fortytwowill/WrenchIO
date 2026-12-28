/** A tiny SMTP server that keeps what the app sends, and a reader for the text of its PDF reports. */
import { createServer, type Socket } from "node:net";
import { inflateSync } from "node:zlib";

export interface Received {
  to: string[];
  subject: string;
  html: string;
  attachments: { filename: string; bytes: Buffer }[];
}

export interface Mailbox {
  url: string;
  mails: Received[];
  /** Mails sent to this address since the last `clear`. */
  to: (address: string) => Received[];
  clear: () => void;
  /** While set, the server does not go on with a mail until this settles. */
  hold?: Promise<void>;
  stop: () => void;
}

const bytesOf = (body: string, encoding: string): Buffer => {
  if (encoding === "base64") return Buffer.from(body, "base64");
  if (encoding !== "quoted-printable") return Buffer.from(body, "latin1");
  const joined = body.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  return Buffer.from(joined, "latin1");
};

/** RFC 2047 words and RFC 2231 parameters, enough for what nodemailer writes. */
const header = (value: string) =>
  value
    .replace(/\?=\s+=\?/g, "?==?")
    .replace(/(=\?UTF-8\?[BQ]\?[^?]*\?=)+/gi, (run) => {
      const parts = [...run.matchAll(/=\?UTF-8\?([BQ])\?([^?]*)\?=/gi)].map(([, kind, text]) =>
        kind!.toUpperCase() === "B" ? Buffer.from(text!, "base64") : bytesOf(text!.replace(/_/g, " "), "quoted-printable"),
      );
      return Buffer.concat(parts).toString("utf8");
    });

function parsePart(raw: string, mail: Received): void {
  const split = raw.indexOf("\r\n\r\n");
  const head = raw.slice(0, split).replace(/\r\n[ \t]+/g, " ");
  const body = raw.slice(split + 4);
  const get = (name: string) => new RegExp(`^${name}: (.*)$`, "im").exec(head)?.[1] ?? "";
  const type = get("Content-Type");
  const boundary = /boundary="?([^";]+)"?/.exec(type)?.[1];
  if (boundary) {
    for (const piece of body.split(`--${boundary}`).slice(1, -1)) parsePart(piece.replace(/^\r\n/, ""), mail);
    return;
  }
  const bytes = bytesOf(body.replace(/\r\n$/, ""), get("Content-Transfer-Encoding").toLowerCase());
  const disposition = get("Content-Disposition");
  if (disposition.startsWith("attachment")) {
    const extended = [...disposition.matchAll(/filename\*(?:\d+\*?)?=(?:utf-8'')?([^;\s]+)/gi)].map((m) => m[1]!.replace(/"/g, ""));
    const plain = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? "";
    mail.attachments.push({ filename: extended.length ? decodeURIComponent(extended.join("")) : header(plain), bytes });
  } else if (type.startsWith("text/html")) mail.html = bytes.toString("utf8");
}

export async function startMailbox(): Promise<Mailbox> {
  const mails: Received[] = [];
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    let buffer = "";
    let to: string[] = [];
    let data = false;
    socket.setEncoding("latin1");
    socket.write("220 sink\r\n");
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      for (;;) {
        if (data) {
          const end = buffer.indexOf("\r\n.\r\n");
          if (end < 0) return;
          const raw = buffer.slice(0, end + 2).replace(/^\.\./gm, ".");
          buffer = buffer.slice(end + 5);
          data = false;
          const head = raw.slice(0, raw.indexOf("\r\n\r\n")).replace(/\r\n[ \t]+/g, " ");
          const mail: Received = { to, subject: header(/^Subject: (.*)$/im.exec(head)?.[1] ?? ""), html: "", attachments: [] };
          parsePart(raw, mail);
          mails.push(mail);
          to = [];
          socket.write("250 ok\r\n");
          continue;
        }
        const end = buffer.indexOf("\r\n");
        if (end < 0) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const command = line.slice(0, 4).toUpperCase();
        if (command === "RCPT") to.push(/<([^>]*)>/.exec(line)![1]!);
        if (command === "DATA") {
          data = true;
          void Promise.resolve(box.hold).then(() => socket.write("354 go\r\n"));
        } else if (command === "QUIT") socket.end("221 bye\r\n");
        // As a real server answers for an unknown address: it names it.
        else if (command === "RCPT" && to.at(-1)!.startsWith("refused")) socket.write(`550 5.1.1 <${to.pop()}> unknown user\r\n`);
        else socket.write("250 ok\r\n");
      }
    });
  });
  const listening = Promise.withResolvers<void>();
  server.listen(0, "127.0.0.1", () => listening.resolve());
  await listening.promise;
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  const box: Mailbox = {
    url: `smtp://127.0.0.1:${address.port}`,
    mails,
    to: (who) => mails.filter((m) => m.to.includes(who)),
    clear: () => void (mails.length = 0),
    stop: () => {
      for (const socket of sockets) socket.destroy();
      server.close();
    },
  };
  return box;
}

/** Untranslated keys and unfilled placeholders, as a user would see them. */
export const untranslated = (text: string): string[] =>
  text.match(/\{\{\w*\}\}|\b(?:email|notifications|workOrders|planning|accounts|errors|files|assets|inventory)\.[a-z]\w+|\b(?:report|status|priority|relation)_\w+|\bundefined\b|\[object Object\]/g) ?? [];

/** The text of a PDF made by pdfkit: each glyph code is looked up in its font's ToUnicode map. */
export function pdfText(pdf: Buffer): string {
  const source = pdf.toString("latin1");
  const objects = new Map<string, string>();
  for (const [, id, body] of source.matchAll(/(\d+) 0 obj\s([\s\S]*?)endobj/g)) objects.set(id!, body!);
  const stream = (body: string): string => {
    const found = /stream\n([\s\S]*?)\nendstream/.exec(body);
    if (!found) return "";
    const bytes = Buffer.from(found[1]!, "latin1");
    return (body.includes("FlateDecode") ? inflateSync(bytes) : bytes).toString("latin1");
  };
  const unicode = (hex: string) => String.fromCharCode(...(hex.match(/.{4}/g) ?? []).map((h) => parseInt(h, 16)));
  const fonts = new Map<string, Map<number, string>>();
  for (const [, name, id] of source.matchAll(/\/(F\d+) (\d+) 0 R/g)) {
    const toUnicode = /\/ToUnicode (\d+) 0 R/.exec(objects.get(id!) ?? "")?.[1];
    if (!toUnicode) continue;
    const map = new Map<number, string>();
    for (const [, from, , list] of stream(objects.get(toUnicode)!).matchAll(/<(\w+)>\s*<(\w+)>\s*\[([^\]]*)\]/g))
      [...list!.matchAll(/<([\w ]*)>/g)].forEach((m, i) => map.set(parseInt(from!, 16) + i, unicode(m[1]!.replace(/ /g, ""))));
    fonts.set(name!, map);
  }
  let text = "";
  for (const body of objects.values()) {
    if (!body.includes("stream")) continue;
    let content: string;
    try {
      content = stream(body);
    } catch {
      continue;
    }
    if (!content.includes(" Tf")) continue;
    let font: Map<number, string> | undefined;
    let line: string | undefined;
    // Words are drawn one by one: a new line starts where the height changes.
    for (const [, y, name, shown] of content.matchAll(/1 0 0 1 [\d.]+ ([\d.]+) Tm|\/(F\d+) [\d.]+ Tf|\[([^\]]*)\] TJ/g)) {
      if (y) {
        if (y !== line) text += "\n";
        line = y;
      } else if (name) font = fonts.get(name);
      else
        for (const [, hex] of shown!.matchAll(/<(\w*)>/g))
          for (const code of hex!.match(/.{4}/g) ?? []) text += font?.get(parseInt(code, 16)) ?? "";
    }
  }
  return text;
}
