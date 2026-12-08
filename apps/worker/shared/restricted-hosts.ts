// Most D1 rooms on these hosts carried no annotations: the proxy was being used to get past school filters,
// which gets a domain classed as an unblocker and every share link blocked with it. The extension still works there.
const RESTRICTED_HOSTS = [
  'youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'tiktok.com',
  'instagram.com',
  'discord.com',
  'discord.gg',
  'snapchat.com',
  'twitch.tv',
  'roblox.com',
  'poki.com',
  'pokigames.com',
  'easy-games.io',
  'crazygames.com',
  'coolmathgames.com',
  'now.gg',
  'myinstants.com',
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
    const host = new URL(url).hostname.toLowerCase().replace(/\.+$/, '');
    if (RESTRICTED_TLDS.some((tld) => host.endsWith(`.${tld}`))) return true;
    return RESTRICTED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

export const RESTRICTED_SITE_MESSAGE =
  "MarkLayer doesn't open video, social, gaming or adult sites. To annotate one, use the MarkLayer extension on the live site.";
