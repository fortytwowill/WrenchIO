/** People named in a comment, written by the web app as `@[Name](user:5)`. */
const MENTION = /@\[(.*?)\]\(user:(\d+)\)/g;

export const mentionedIds = (text: string): number[] =>
  [...text.matchAll(MENTION)].map((m) => Number(m[2])).filter(Number.isSafeInteger);

export const replaceMentions = (text: string, show: (name: string) => string): string =>
  text.replace(MENTION, (_, name: string) => show(name));

export const withoutMentionIds = (text: string): string => replaceMentions(text, (name) => `@${name}`);
