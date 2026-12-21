// Student voice helpers shared by learning-aid generation and the skill-aware
// question-answering path. Plain-language rewrites, everyday analogies and
// real-world applications grounded in authored chapter context.

export function safeStr(value) {
  if (value == null) return '';
  if (Array.isArray(value)) return value.join(' ');
  return String(value);
}

// Simple, student-friendly explanation: strips jargon, short sentences, plain words.
export function simpleExplain(text) {
  const t = safeStr(text).replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const jargon = [
    ['photosynthesis', 'plants making food using sunlight'],
    ['respiration', 'cells releasing energy from food'],
    ['constitution', 'the supreme law of the land'],
    ['democracy', 'rule by the people'],
    ['federalism', 'sharing power between centre and states'],
    ['globalisation', 'countries connecting through trade and technology'],
    ['inflation', 'prices rising over time'],
    ['gravity', 'the force that pulls things toward Earth'],
    ['acceleration', 'how quickly speed changes'],
    ['refraction', 'light bending when it changes medium'],
    ['evaporation', 'water turning into vapour'],
    ['combustion', 'burning'],
    ['oxidation', 'a substance reacting with oxygen'],
    ['catalyst', 'something that speeds up a reaction without being used up'],
    ['allele', 'a version of a gene'],
    ['photosynthetic', 'related to plants making food'],
    ['autotrophic', 'making its own food'],
    ['heterotrophic', 'depending on others for food'],
  ];
  let simplified = t;
  for (const [j, rep] of jargon) {
    simplified = simplified.replace(new RegExp(j, 'gi'), rep);
  }
  let out = simplified;
  if (!/[.!?]$/.test(out)) out += '.';
  return out;
}

// Memorable analogy: maps an abstract concept to an everyday Indian-life image.
export function makeAnalogy(conceptName, chapterName, conceptText) {
  const c = String(conceptName || '').trim();
  const ch = String(chapterName || '').trim();
  const ctx = safeStr(conceptText).toLowerCase();
  const analogies = {
    'hcf': 'Think of HCF like cutting two cakes of different sizes into the largest equal pieces with nothing left over.',
    'lcm': 'LCM is like two buses leaving a stand at different intervals — when will they leave together again?',
    'irrational': 'An irrational number is like a road that never ends and never repeats its pattern.',
    'polynomial': 'A polynomial is like a recipe with ingredients raised to whole-number powers.',
    'quadratic': 'A quadratic equation is like throwing a ball — its path forms a curve (parabola).',
    'triangle': 'Congruent triangles are like two identical photo prints; similar triangles are like a print and its enlargement.',
    'circle': 'A tangent to a circle is like a road just touching a roundabout at one point.',
    'trigonometry': 'Trigonometry is like measuring a tree height using its shadow and the angle of the sun.',
    'arithmetic progression': 'An AP is like climbing stairs where every step is the same height.',
    'probability': 'Probability is like drawing one ticket from a raffle — your chance of winning.',
    'statistics': 'Statistics is like summarising your class marks into one average number.',
    'photosynthesis': 'Photosynthesis is like a plant kitchen cooking food using sunlight, water and air.',
    'respiration': 'Respiration is like burning food in your cells to release energy, just like burning wood releases heat.',
    'refraction': 'Refraction is like a straw looking bent in a glass of water.',
    'ohm': "Ohm's law is like water flow through a pipe — voltage is pressure, current is flow, resistance is a narrow part.",
    'democracy': 'Democracy is like a class choosing its monitor by voting.',
    'federalism': 'Federalism is like a family sharing decisions between parents and children.',
    'globalisation': 'Globalisation is like your neighbourhood shop selling products from many countries.',
    'non-cooperation': 'Non-Cooperation is like students peacefully refusing to attend classes until demands are met.',
    'consumer rights': 'Consumer rights are like a shopkeeper giving you a proper bill and replacing a defective item.',
  };
  const key = c.toLowerCase();
  for (const [k, a] of Object.entries(analogies)) {
    if (key.includes(k) || ctx.includes(k)) return a;
  }
  if (ch.toLowerCase().includes('math')) return `Think of ${c} like a tool in a toolbox — used to solve a specific kind of problem.`;
  if (ch.toLowerCase().includes('science')) return `Think of ${c} like a everyday phenomenon you can observe at home.`;
  if (ch.toLowerCase().includes('social')) return `Think of ${c} like a rule or event that shapes how people live together.`;
  return `Think of ${c} like a familiar everyday example you already know.`;
}

// Real-world application: when and where to use this concept, with Indian context.
export function realWorldApply(conceptName, subjectId, chapterName) {
  const c = String(conceptName || '').trim();
  const sub = String(subjectId || '').toLowerCase();
  const applications = {
    'hcf': 'Use when dividing items equally — e.g. packing 420 samosas and 130 water bottles into identical gift boxes (HCF = 10 boxes).',
    'lcm': 'Use when two repeating events coincide — e.g. two buses leaving every 12 and 18 minutes will leave together after LCM(12,18) = 36 minutes.',
    'irrational': 'Use when measuring diagonal lengths — e.g. the diagonal of a square tile of side 1 unit is √2, which never ends.',
    'polynomial': 'Use in business — e.g. profit = (price × quantity) − (rent + staff), which is a polynomial in quantity.',
    'quadratic': 'Use in physics — e.g. a ball thrown upward follows a quadratic path; you can find when it hits the ground.',
    'triangle': 'Use in construction — e.g. checking if a triangular frame is congruent to the design before erecting a roof.',
    'circle': 'Use in wheels — e.g. the distance a wheel travels in one rotation equals its circumference (2πr).',
    'trigonometry': 'Use in surveying — e.g. finding the height of Qutub Minar using the angle of elevation and distance from base.',
    'arithmetic progression': 'Use in savings — e.g. saving ₹50 more each month: ₹500, ₹550, ₹600… is an AP.',
    'probability': 'Use in risk — e.g. chance of drawing a red card from 52 cards is 26/52 = 1/2.',
    'statistics': 'Use in report cards — e.g. your average (mean) across subjects shows overall performance.',
    'photosynthesis': 'Use in farming — e.g. farmers ensure crops get sunlight, water and CO₂ so plants can make food.',
    'respiration': 'Use in health — e.g. during exercise you breathe faster because cells need more energy from respiration.',
    'refraction': 'Use in lenses — e.g. spectacles and camera lenses bend light to focus images.',
    'ohm': 'Use in home wiring — e.g. choosing the right fuse based on current (I = V/R) drawn by appliances.',
    'democracy': 'Use in elections — e.g. voting for class monitor or MP is direct participation in democracy.',
    'federalism': 'Use in governance — e.g. education policy is decided by states, while defence is decided by the Centre.',
    'globalisation': 'Use in trade — e.g. buying a phone with parts from multiple countries assembled in India.',
    'non-cooperation': 'Use in civic action — e.g. peaceful boycott of goods to protest unfair policies.',
    'consumer rights': 'Use in shopping — e.g. demanding a bill and replacing a defective product within warranty.',
  };
  const key = c.toLowerCase();
  for (const [k, app] of Object.entries(applications)) {
    if (key.includes(k)) return app;
  }
  if (sub === 'mathematics') return `Use when solving board questions that ask about ${c}; write the formula, substitute values, and show each step.`;
  if (sub === 'science') return `Use when explaining everyday events — observe, identify ${c}, and relate it to what you see at home or school.`;
  if (sub === 'social-science') return `Use when understanding news or history — e.g. how ${c} affects people's lives and government decisions.`;
  if (sub === 'english') return `Use when writing or speaking — e.g. applying grammar rules makes your English clearer and correct.`;
  return `Use in exams and daily life whenever you encounter ${c}; identify it, state the rule, and apply it step by step.`;
}

// Memory hook: memorable phrase grounded in the full concept text.
export function memoryHook(text, name) {
  const t = safeStr(text).replace(/\s+/g, ' ').trim();
  const n = String(name || '').trim();
  if (!t) return `Remember ${n}: first identify it, then apply the rule step by step.`;
  return `Remember ${n}: ${t}`;
}
