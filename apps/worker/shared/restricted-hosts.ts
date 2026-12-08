// Sites the proxy refuses to load. Measured in D1 (Sep–Dec 2026): most rooms on these hosts carried no
// annotations at all — the proxy was being used to get past school web filters, which is how a domain gets
// classed as an unblocker and starts being blocked for everyone's share links. The extension still works on them.
const RESTRICTED_HOSTS = [
  // video and social
  'youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'tiktok.com',
  'instagram.com',
  'discord.com',
  'discord.gg',
  'snapchat.com',
  'twitch.tv',
  // games
  'roblox.com',
  'poki.com',
  'pokigames.com',
  'easy-games.io',
  'crazygames.com',
  'coolmathgames.com',
  'now.gg',
  'myinstants.com',
  // adult
  'pornhub.com',
  'xvideos.com',
  'xnxx.com',
  'xhamster.com',
  'redtube.com',
  'youporn.com',
  'spankbang.com',
  'rule34.xxx',
  'onlyfans.com',
  'chaturbate.com',
];

const RESTRICTED_TLDS = ['xxx', 'porn', 'sex', 'adult'];

export function isRestrictedUrl(url: string | URL): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/\.$/, '');
    if (RESTRICTED_TLDS.some((tld) => host.endsWith(`.${tld}`))) return true;
    return RESTRICTED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

export const RESTRICTED_SITE_MESSAGE =
  "MarkLayer doesn't open video, social, gaming or adult sites. To annotate one, use the MarkLayer extension on the live site.";
