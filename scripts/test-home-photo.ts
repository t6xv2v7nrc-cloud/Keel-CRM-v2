// The photo beside a home: shown only from Keel's own storage, opened from anywhere else, never a broken picture.
import { readFileSync } from 'node:fs';
import { canShow, photoOf } from '../src/lib/homePhoto';

let bad = 0;
const check = (what: string, ok: boolean) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) bad++; };
const OURS = 'https://demo.supabase.co';
const PIC = `${OURS}/storage/v1/object/public/homes/demo.jpg`;

check('no photo: nothing to show or open, so it asks for one', JSON.stringify(photoOf({}, OURS)) === JSON.stringify({ src: null, link: null, inHand: false }));
check('a picture in Keel\'s own storage is shown', photoOf({ photo_urls: [PIC] }, OURS).src === PIC);
check('an album somewhere else opens, never a broken picture', (() => { const x = photoOf({ photo_urls: ['https://photos.example.com/album/1'] }, OURS); return x.src === null && x.link === 'https://photos.example.com/album/1'; })());
check('a picture on another site opens too: the page may not show it', !canShow('https://example.com/a.jpg', OURS) && photoOf({ photo_urls: ['https://example.com/a.jpg'] }, OURS).link === 'https://example.com/a.jpg');
check('the one that can be shown wins over an album before it', photoOf({ photo_urls: ['https://photos.example.com/a', PIC] }, OURS).src === PIC);
check('the video link opens when there are no photos', photoOf({ media_url: 'https://video.example.com/1' }, OURS).link === 'https://video.example.com/1');
check('something that is not a link is left out', photoOf({ photo_urls: ['ask for them', ' '] }, OURS).link === null && !photoOf({ media_url: 'javascript:alert(1)' }, OURS).link);
check('photos in hand with no link say so', photoOf({ has_media: true }, OURS).inHand && photoOf({ photo_count: 3 }, OURS).inHand && !photoOf({ has_media: true, photo_urls: [PIC] }, OURS).inHand);
check('only over https, and only a picture', !canShow('http://demo.supabase.co/a.jpg', OURS) && !canShow(`${OURS}/a.pdf`, OURS) && !canShow(PIC, ''));
const csp = readFileSync('netlify.toml', 'utf8');
check('the security rules still name the sites pictures may come from, and have not been opened to any site', /img-src 'self'[^;]*supabase\.co/.test(csp) && !/img-src[^;]*\shttps:\s/.test(csp));

console.log(bad ? `\n${bad} failed` : '\nAll home photo checks passed');
process.exit(bad ? 1 : 0);
