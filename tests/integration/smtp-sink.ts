/** A mail server that keeps what it is sent. Start it before the app and pass its url as SMTP_URL. */
import { createServer, type AddressInfo } from "node:net";

export interface Received {
  to: string[];
  /** Headers and body as sent. */
  raw: string;
}

export interface MailSink {
  url: string;
  received: Received[];
  stop: () => void;
}

export async function startMailSink(): Promise<MailSink> {
  const received: Received[] = [];
  const server = createServer((socket) => {
    let buffer = "";
    let to: string[] = [];
    let inData = false;
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      for (;;) {
        const end = buffer.indexOf(inData ? "\r\n.\r\n" : "\r\n");
        if (end < 0) return;
        const piece = buffer.slice(0, end);
        buffer = buffer.slice(end + (inData ? 5 : 2));
        if (inData) {
          inData = false;
          received.push({ to, raw: piece });
          to = [];
          socket.write("250 kept\r\n");
        } else if (/^DATA/i.test(piece)) {
          inData = true;
          socket.write("354 go\r\n");
        } else if (/^QUIT/i.test(piece)) {
          socket.end("221 bye\r\n");
        } else {
          const rcpt = /^RCPT TO:<([^>]*)>/i.exec(piece)?.[1];
          if (rcpt) to.push(rcpt);
          socket.write("250 ok\r\n");
        }
      }
    });
    socket.on("error", () => {});
    socket.write("220 sink\r\n");
  });
  const listening = Promise.withResolvers<void>();
  server.listen(0, "127.0.0.1", () => listening.resolve());
  await listening.promise;
  return { url: `smtp://127.0.0.1:${(server.address() as AddressInfo).port}`, received, stop: () => void server.close() };
}
