// This exercise deliberately holds postflop effective depth constant. Neither
// the player's preflop stack nor the opponent's covering stack is a solve input
// that can be varied to manufacture another board.
export const FLOP_PRACTICE_DATASET = 'training.cash.six.srp.80.20261213';
export const FLOP_PRACTICE_TERMS = '80 BB effective on the flop, no rake, conditional on authored preflop ranges.';

export function isFixedFlopPractice(question) {
  const policy = question?.solverPolicy;
  const key = policy?.key;
  const source = policy?.sourceArtifact;
  const scenario = question?.scenario;
  if (!matchesFixedFlopScope(question) || !Array.isArray(key?.stackVector)) return false;
  const players = key.stackVector.filter(seat => seat?.active);
  return policy?.kind === 'exact'
    && source?.system === 'solved_spots_gold_v31' && source.machineId === 'M1'
    && typeof source.scenarioHash === 'string' && source.scenarioHash.startsWith('v31:' + FLOP_PRACTICE_DATASET + ':')
    && scenario?.scenarioHash === source.scenarioHash
    && typeof question.question === 'string' && question.question.includes(FLOP_PRACTICE_TERMS)
    && policy.node?.sourceNode === 'r:0:c' && key?.street === 'flop'
    && Array.isArray(key.board) && key.board.length === 3 && key.tableSize === 6 && key.rake?.percent === 0
    && key.tournamentUtility?.mode === 'cash' && key.tournamentUtility.model === 'chip_ev'
    && key.positions?.hero && players.length === 2 && key.blinds?.bigBlind === 100
    && Math.min(...players.map(seat => seat.stackChips - seat.committedChips)) === 8000
    && players.every(seat => (seat.stackChips - seat.committedChips) / 100 ===
      (seat.position === key.positions.hero ? scenario.heroStack : scenario.villainStack));
}

// At r:0:c, the only decision between the authored flop root and Hero
// is OOP checking. The probability is conditional on the dealt flop and
// holding. Remove those five cards before summing both range vectors.
export function validFixedFlopEvidence(question, evidence) {
  const source = question?.solverPolicy?.sourceArtifact;
  const reach = evidence?.reach;
  if (!isFixedFlopPractice(question) || !reach ||
      evidence.convergence?.unit !== 'percent_of_root_pot' || evidence.convergence.maximum > 1 ||
      reach.manifestChecksum !== source.manifestChecksum ||
      reach.condition !== 'holding_and_flop' ||
      ![reach.ipWeight, reach.oopCompatibleOnBoard, reach.oopCompatibleAfterCheck]
        .every(n => Number.isFinite(n) && n > 0) ||
      reach.ipWeight > 1 || reach.oopCompatibleAfterCheck > reach.oopCompatibleOnBoard ||
      reach.oopCompatibleOnBoard > 1081) return false;
  return Number.isFinite(evidence.pathProbability) &&
    Math.abs(reach.oopCompatibleAfterCheck / reach.oopCompatibleOnBoard - evidence.pathProbability) < 1e-10;
}

// Protected consumer scope for Mixed Strategies only. The original cash-002
// input approval remains unchanged. M1 dataset f1822ea9-1e4e-4d2f-860c-fecfe0cb4cd7,
// run fa219be7-97f3-4d54-8423-4c39f3674622. Each signed artifact permits one
// different holding here. This does not grant question review or model rights.
const mixedSources = Object.freeze({
  '868070a4-9ea1-5056-9171-0b73c2670a6d': 'e4796bf00e99a9d1316ab1a87a888fc8e4683f79198bb107f92fdf2c603c314b:7cKc',
  '1d9e53c5-54b2-5641-988c-c494f153ecfa': 'ff6ea5ac7defcdeeec0a467835d33ee1eaaf5ef764260b78873ee789a395dc28:7c7s',
  '6b4553df-1f25-520f-acb4-104e9ccd1860': '8524b2085f02ab71b352047fbd852b4aa5e3aa6ea7bb1d90bca419e114e548b3:3sQs',
  'cde41c1a-7c85-5471-bd14-4ba94f0f11b2': '7067c5800e7a45b75e2a85230d72ce251af525e16d1316dfbb14b0c5eda89531:7sJs',
  'b7916857-7e01-57a7-bb6a-eaf806d1ab2c': '5181bf4eba407a0fb1e77b3391cab32daadac08435e1965e7bc7b0e178b33523:9cAd',
  '3d45916a-3985-52d6-ba45-84572ca923a4': '023f58d9188786c5f1f1535f74a785cc7187fed5df99cc5b883a5751b03d5fc4:7hJh',
  '37cd7e26-1ea7-50ae-9a07-fa614f495dfc': '4049c1756b99e023c812ceaee27f0f27ec8e6995d7ee5075967aa86860f879e7:6sKs',
  '701ee680-809f-57cc-8faa-89593087d758': '0052be4f5cb73be7d7b6f7b077210e23ae31c5fad227946885445e0e63b69707:QcKh',
  '140e2fd8-8611-5680-9d8c-4b8b74c431ca': '8782bf362a1ee809559054f86d0d1bfa18d5744807b753abc4d02fd34bb8c11d:KhAh',
  '1b2e043d-0991-5985-911a-7e80c4492406': 'da1524b56c0ff97d37b0d31761a18b87d74a2b31303d47febe8837a0c2eecd56:7s8s',
  '0e0ff8e3-548f-5e23-9526-d35926271ac4': '81630e9beb606ec42a8ea6722cff15c4691a392f1c0806960d1ab13b57708073:JcAc',
  '5ed946fb-f0cb-5893-be03-ae14842dbf5c': 'add8660234911120078f4cef6cab05d4d244b6a70cc1414f6ed4c40f9c10c70f:8c8d',
  '46457938-3f74-5ee1-886b-2539273a9a10': '079e65627c73f9eb2e6bb22c43ff5d5ce8c70dbd81f5dab14967ba14e11b37e7:JsAs',
  '2ca909b6-e9d1-5c89-877b-bcf09044fc1c': '3c75b904c7f30c7bf845903bd3172b9920f9d258fedc6d0ca51b35ad3ad9f5a5:8sAs',
  'ba19e271-c2cc-5445-a8f3-711bcb4135a7': '35b8cb548dcb846eb07648754cf5980ce2478b9dd0a098924cd3ccd87293fa23:JsAc',
  '22b75d3b-ccbf-5714-ac38-a3db4b417849': '85467a3bd4f99e525b1a01f39a63f1e2fcc3bd09517a9b940ce9fe68c3be7ed1:KhKs',
  '34ebc029-f814-5a81-ad7e-5f7caa579cd1': 'e46a4229b6b212f6b171fdd6a9fb3408878a1cc421222663e6552e2cbf3ca611:TcAc',
  '232137a9-1759-57bf-87aa-18acc67453af': '7adb300788b6c983f896b416370d764aa8411d8ed17a22a2215f24f81e664a86:TcTh',
  'e48f80e7-7771-5aac-986a-b0862c28d2b2': 'b542019316492eb174b44f5a7542d5516a8476aada5273b3beab47461c1b5fc8:ThAh',
  '29a2a126-d8c5-584c-ae3f-f97cc3e8d228': 'dfd9ccd9b25acb8c5cc2062a891298200e23d657cae2c2d4cf9d13211808d29b:2sAs',
  'b55a4aef-5263-524f-bd7d-d770ff74936b': 'beaae49a7ac2dac1a2027e136c56c62dbecaae1f9ee9aecab1654f29af1eedf2:9dTs',
  '2d2a80e1-1111-5ad6-bb88-2d6385784d14': '93c50e9fbf95c4b366386c71e19be55dfc6c0aab013850e271c9c5ea86152611:KdAs',
  '8a1d1d81-6c53-5bb5-87ce-b909677e40a7': '1e3f6d15a3930f97481da5dae2e222576f7ed3b3994c1d970d7c50f33deb0e13:QhAd',
  '48461580-e1db-5ff1-916b-7e72b123b0a8': '42117b6282d556ef823cfeb0847a17445c41e68841945318563c762bc29d77b0:9sAs',
  'dedeaa84-657a-56e2-ad19-cf3a6c990e76': 'e7e4601c1360573bc18443af7c7d93344248edebc7766814cf2a3267d6b8e358:JcQc',
  '0f7f39df-6e74-5fe7-b034-dea72421a37a': '9dd3a112b07c9611677c58c7ad826fc833a3511ab2506c499785fc210d1fd958:9hJc',
  '5fb2656c-6b0f-5eb7-82f5-117e38f84184': '249baca281d12305dc90a3584e4146a061f275924c445739764426a811d6ed77:QdKd',
  '161a5600-e2f5-577d-b218-8e6e0756a817': 'cb576a3a08a1e793e779b720ed9c82c8982826eb63ab69907fc67f920ec57097:6d6s',
  'd56d3ef4-61dd-5d28-b1ff-415feef95290': '374f0bbadf7ac52d73dcec7ba5372eed3dfebd43893f12a740b0352b2e166cb3:8d9d',
  '64ec4fa0-f9d1-5655-838e-3afb5c6e1089': '08b744638f29ddc8f41c28369a4fbfff740dea15014aeb71792a1ed2297c5186:QcKc',
  'be4f6b4c-a43e-59a5-b493-208ff980bb80': 'bd5e94ffa63dcdd8b5cf0b7f2745bc9ef271bf89f1c603092db3c694cb4b61b9:KcAh',
  'c0532ccc-939a-5dd7-8de1-b6057f9ea927': 'df23df0eccc9507cf8ad6e1f4217af66e3c0019f9c4cf80424ef1c42cb009ee3:9sJs',
  'f1d30573-ce56-54cc-9dbd-0af0e3d17997': '1d43493d470b8a9b4618a227e8f1996f3a2dccd61337c31f0b370d25e15d3f88:ThKh',
  '1d6c6b7f-a95d-5da6-9809-cf1bff546ad3': '4df4f23a5d0056395edf88cbbc4a2e1a5e0a75ebad77b182aac45f9b460a5a71:KhAs',
});

export function mixedFlopSourceId(id) {
  return typeof id === 'string' && Object.hasOwn(mixedSources, id);
}

// Each entry pins the signed M1 checksum and, in order, one Position
// Power and one Texture Reading holding. This scope is independent of
// Mixed Strategies and does not admit an unreviewed question.
const lessonSources = Object.freeze({
  '868070a4-9ea1-5056-9171-0b73c2670a6d': 'e4796bf00e99a9d1316ab1a87a888fc8e4683f79198bb107f92fdf2c603c314b:6dAs:8dQd',
  '1d9e53c5-54b2-5641-988c-c494f153ecfa': 'ff6ea5ac7defcdeeec0a467835d33ee1eaaf5ef764260b78873ee789a395dc28:3c3h:4d6d',
  '6b4553df-1f25-520f-acb4-104e9ccd1860': '8524b2085f02ab71b352047fbd852b4aa5e3aa6ea7bb1d90bca419e114e548b3:KcKs:KdKs',
  'cde41c1a-7c85-5471-bd14-4ba94f0f11b2': '7067c5800e7a45b75e2a85230d72ce251af525e16d1316dfbb14b0c5eda89531:8hKh:4c5c',
  'b7916857-7e01-57a7-bb6a-eaf806d1ab2c': '5181bf4eba407a0fb1e77b3391cab32daadac08435e1965e7bc7b0e178b33523:QcAh:2sAd',
  '3d45916a-3985-52d6-ba45-84572ca923a4': '023f58d9188786c5f1f1535f74a785cc7187fed5df99cc5b883a5751b03d5fc4:9sKh:6cQc',
  '37cd7e26-1ea7-50ae-9a07-fa614f495dfc': '4049c1756b99e023c812ceaee27f0f27ec8e6995d7ee5075967aa86860f879e7:9dTd:9dTh',
  '701ee680-809f-57cc-8faa-89593087d758': '0052be4f5cb73be7d7b6f7b077210e23ae31c5fad227946885445e0e63b69707:8c9c:8sJs',
  '140e2fd8-8611-5680-9d8c-4b8b74c431ca': '8782bf362a1ee809559054f86d0d1bfa18d5744807b753abc4d02fd34bb8c11d:7c7d:2h2s',
  '1b2e043d-0991-5985-911a-7e80c4492406': 'da1524b56c0ff97d37b0d31761a18b87d74a2b31303d47febe8837a0c2eecd56:7c8c:8dTd',
  '0e0ff8e3-548f-5e23-9526-d35926271ac4': '81630e9beb606ec42a8ea6722cff15c4691a392f1c0806960d1ab13b57708073:8cKc:5sKs',
  '5ed946fb-f0cb-5893-be03-ae14842dbf5c': 'add8660234911120078f4cef6cab05d4d244b6a70cc1414f6ed4c40f9c10c70f:7s8s:8dJd',
  '46457938-3f74-5ee1-886b-2539273a9a10': '079e65627c73f9eb2e6bb22c43ff5d5ce8c70dbd81f5dab14967ba14e11b37e7:JdQh:8cAc',
  '2ca909b6-e9d1-5c89-877b-bcf09044fc1c': '3c75b904c7f30c7bf845903bd3172b9920f9d258fedc6d0ca51b35ad3ad9f5a5:7d7h:8d8h',
  'ba19e271-c2cc-5445-a8f3-711bcb4135a7': '35b8cb548dcb846eb07648754cf5980ce2478b9dd0a098924cd3ccd87293fa23:KdAd:KdAs',
  '22b75d3b-ccbf-5714-ac38-a3db4b417849': '85467a3bd4f99e525b1a01f39a63f1e2fcc3bd09517a9b940ce9fe68c3be7ed1:JcAs:KcAc',
  '34ebc029-f814-5a81-ad7e-5f7caa579cd1': 'e46a4229b6b212f6b171fdd6a9fb3408878a1cc421222663e6552e2cbf3ca611:7c7h:7d7s',
  'a419ad44-d394-5d92-b849-b551d8d0ff48': 'd9c6ec02d1e85b0f1a185d72ee0b7555904dd9d45317275e34808bf4ff2c4eda:JdQd:TdQd',
  '232137a9-1759-57bf-87aa-18acc67453af': '7adb300788b6c983f896b416370d764aa8411d8ed17a22a2215f24f81e664a86:ThAs:TsAs',
  'e48f80e7-7771-5aac-986a-b0862c28d2b2': 'b542019316492eb174b44f5a7542d5516a8476aada5273b3beab47461c1b5fc8:TdAh:8sAs',
  '29a2a126-d8c5-584c-ae3f-f97cc3e8d228': 'dfd9ccd9b25acb8c5cc2062a891298200e23d657cae2c2d4cf9d13211808d29b:8c8h:9c9h',
  'b55a4aef-5263-524f-bd7d-d770ff74936b': 'beaae49a7ac2dac1a2027e136c56c62dbecaae1f9ee9aecab1654f29af1eedf2:TdJs:QcKc',
  '2d2a80e1-1111-5ad6-bb88-2d6385784d14': '93c50e9fbf95c4b366386c71e19be55dfc6c0aab013850e271c9c5ea86152611:TcAs:2dAd',
  '8a1d1d81-6c53-5bb5-87ce-b909677e40a7': '1e3f6d15a3930f97481da5dae2e222576f7ed3b3994c1d970d7c50f33deb0e13:5cQc:QsKs',
  '48461580-e1db-5ff1-916b-7e72b123b0a8': '42117b6282d556ef823cfeb0847a17445c41e68841945318563c762bc29d77b0:TdQs:4sTs',
  'dedeaa84-657a-56e2-ad19-cf3a6c990e76': 'e7e4601c1360573bc18443af7c7d93344248edebc7766814cf2a3267d6b8e358:5dJd:3cJc',
  '0f7f39df-6e74-5fe7-b034-dea72421a37a': '9dd3a112b07c9611677c58c7ad826fc833a3511ab2506c499785fc210d1fd958:3s5s:9hQc',
  '5fb2656c-6b0f-5eb7-82f5-117e38f84184': '249baca281d12305dc90a3584e4146a061f275924c445739764426a811d6ed77:9dAh:TdKd',
  '161a5600-e2f5-577d-b218-8e6e0756a817': 'cb576a3a08a1e793e779b720ed9c82c8982826eb63ab69907fc67f920ec57097:ThKh:QdAh',
  'd56d3ef4-61dd-5d28-b1ff-415feef95290': '374f0bbadf7ac52d73dcec7ba5372eed3dfebd43893f12a740b0352b2e166cb3:JsQs:QhKh',
  '64ec4fa0-f9d1-5655-838e-3afb5c6e1089': '08b744638f29ddc8f41c28369a4fbfff740dea15014aeb71792a1ed2297c5186:QsAc:QhAc',
  'be4f6b4c-a43e-59a5-b493-208ff980bb80': 'bd5e94ffa63dcdd8b5cf0b7f2745bc9ef271bf89f1c603092db3c694cb4b61b9:QdKc:KhAd',
  'c0532ccc-939a-5dd7-8de1-b6057f9ea927': 'df23df0eccc9507cf8ad6e1f4217af66e3c0019f9c4cf80424ef1c42cb009ee3:QdAd:9cJc',
  'f1d30573-ce56-54cc-9dbd-0af0e3d17997': '1d43493d470b8a9b4618a227e8f1996f3a2dccd61337c31f0b370d25e15d3f88:JhAc:3cAc',
  '1d6c6b7f-a95d-5da6-9809-cf1bff546ad3': '4df4f23a5d0056395edf88cbbc4a2e1a5e0a75ebad77b182aac45f9b460a5a71:8cTc:4h4s',
});

export function lessonSourceId(id) {
  return typeof id === 'string' && Object.hasOwn(lessonSources, id);
}

export function lessonHoldingFor(gameId, source) {
  if (!lessonSourceId(source?.artifactId) || source.machineId !== 'M1') return null;
  const [checksum, position, texture] = lessonSources[source.artifactId].split(':');
  if (checksum !== source.sourceArtifactChecksum) return null;
  return gameId === 'cash-006' ? position : gameId === 'cash-022' ? texture : null;
}

export function matchesFixedFlopScope(question) {
  const gameId = question?.gameId;
  if (gameId === 'cash-002') return true;
  if (gameId === 'cash-021') return matchesMixedFlopScope(question);
  const source = question?.solverPolicy?.sourceArtifact;
  const holding = lessonHoldingFor(gameId, source);
  return !!holding && matchesHolding(question, source.sourceArtifactChecksum + ':' + holding);
}

function matchesHolding(question, binding) {
  const source = question?.solverPolicy?.sourceArtifact;
  const cards = question?.heroCards;
  const holding = question?.solverPolicy?.key?.holding;
  const actions = question?.solverPolicy?.actions;
  if (source?.machineId !== 'M1'
    || source.manifestChecksum !== '2ae40229e43812a5759e3ae3bfe15a62b99be231dc583d134a29dc47ddc7a525'
    || !Array.isArray(cards) || cards.length !== 2 || !cards.every(c => typeof c === 'string' && c.length === 2)
    || !Array.isArray(holding) || holding.length !== 2 || !holding.every(c => cards.includes(c)) || holding[0] === holding[1]
    || question.id !== 'pio31:' + question.gameId + ':' + source.artifactId + ':' + holding.join('')
    || binding !== source.sourceArtifactChecksum + ':' + cards.join('')
    || !Array.isArray(actions) || actions.length !== 4) return false;
  return true;
}

export function matchesMixedFlopScope(question) {
  const id = question?.solverPolicy?.sourceArtifact?.artifactId;
  if (question?.gameId !== 'cash-021' || !mixedFlopSourceId(id)
    || !matchesHolding(question, mixedSources[id])) return false;
  const frequencies = question.solverPolicy.actions.map(a => a?.frequency);
  return frequencies.every(f => Number.isFinite(f) && f >= 0 && f <= 0.8)
    && frequencies.filter(f => f >= 0.2).length >= 2;
}
