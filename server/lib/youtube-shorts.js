// Curated YouTube concept Shorts for Ask Tutor.
//
// Hard rule (owner-directed): only quick shorts of 8-20 seconds total
// duration may be attached to a tutor answer. Longer videos — including
// short clips cut from longer videos — are never attached, at any cost.
// Every entry below was verified on 2026-12-30: total duration read from
// the watch page `lengthSeconds` metadata and existence/title/author
// confirmed via the keyless oEmbed check (`validateVideo` in youtube.js).
// Chapters without a qualifying entry simply show no video. The web
// player re-enforces the cap at runtime via the IFrame API
// (`getDuration()` before playback), so even a stale entry cannot play
// a longer video.
import { isValidVideoId } from './youtube.js';

export const SHORT_MAX_SECONDS = 20;
export const SHORT_MIN_SECONDS = 8;

export const SHORTS_CATALOG = [
  {
    videoId: 've6gh3Djt3M',
    subjectId: 'science',
    chapterId: 'life-processes',
    title: 'Photosynthesis | Science Shorts',
    author: 'After School',
    durationSec: 18,
    concept: 'How plants make food from sunlight, water and carbon dioxide.',
    keywords: ['photosynthesis', 'autotrophic', 'chlorophyll', 'plant', 'food'],
  },
  {
    videoId: 'kub-X-yWMxE',
    subjectId: 'science',
    chapterId: 'life-processes',
    title: 'Flow chart of double circulatory system',
    author: 'Hemant Coaching Cafe',
    durationSec: 10,
    concept: 'Flow chart of double circulation through the human heart.',
    keywords: ['double circulation', 'circulation', 'heart', 'blood', 'circulatory'],
  },
  {
    videoId: 'udoMqITkQz0',
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    title: 'Mensuration - Cone formulas class 9,10 | Important formulas',
    durationSec: 9,
    concept: 'Cone surface-area formulas (CSA and TSA) in 9 seconds.',
    keywords: ['cone', 'surface area', 'curved surface', 'total surface', 'formula'],
  },
  {
    videoId: 'ZQpysSEdbhw',
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    title: 'Top 10 Volume Formulas | Class 10 Maths | Quick Revision',
    author: 'Keep on studying',
    durationSec: 10,
    concept: 'Volume formulas for cube, cylinder, cone and sphere in 10 seconds.',
    keywords: ['volume', 'cylinder', 'sphere', 'hemisphere', 'cube', 'cuboid', 'cone'],
  },
];

export function isQualifyingShort(entry) {
  if (!entry || typeof entry !== 'object') return false;
  if (!isValidVideoId(entry.videoId)) return false;
  if (!Number.isFinite(entry.durationSec)) return false;
  return entry.durationSec >= SHORT_MIN_SECONDS && entry.durationSec <= SHORT_MAX_SECONDS;
}

export function findConceptShort({ subjectId, chapterId, question = '' } = {}) {
  if (!subjectId || !chapterId) return null;
  const candidates = SHORTS_CATALOG.filter(
    (entry) => entry.subjectId === subjectId && entry.chapterId === chapterId && isQualifyingShort(entry),
  );
  if (!candidates.length) return null;
  const asked = String(question).toLowerCase();
  let best = null;
  let bestScore = -1;
  for (const entry of candidates) {
    const score = (entry.keywords || []).filter((k) => asked.includes(String(k).toLowerCase())).length;
    if (score > bestScore) {
      best = entry;
      bestScore = score;
    }
  }
  return best ? { ...best } : null;
}
