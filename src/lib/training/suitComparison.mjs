// Offline records for an authored comparison, never an action-grading policy.
// [opener, caller, open chips, flop, A, check A, B, check B, choice order,
//  M1 artifact, checksum, existing context holding, observation].
export const SUIT_COMPARISON_REVISION = '_v1';
const records = [
  ['HJ', 'SB', 300, '9s6s3s', 'TdAs', 0.04146643, 'TsAh', 0.9684781, '2301',
    '1d6c6b7f-a95d-5da6-9809-cf1bff546ad3', '4df4f23a5d0056395edf88cbbc4a2e1a5e0a75ebad77b182aac45f9b460a5a71', 'AcKh',
    'Both Have Four Spades With The Flop. A Holds The Ace Of Spades And B Holds The Ten Of Spades.'],
  ['HJ', 'SB', 300, '9h7h3h', 'JcAh', 0.07080265, 'JdAc', 1, '3201',
    'be4f6b4c-a43e-59a5-b493-208ff980bb80', 'bd5e94ffa63dcdd8b5cf0b7f2745bc9ef271bf89f1c603092db3c694cb4b61b9', 'KdKs',
    'Only A Holds The Ace Of Hearts On This Three-Heart Flop.'],
  ['HJ', 'BB', 300, 'KsJh9s', 'KhAh', 0, 'KhAc', 0.76776101, '2301',
    '701ee680-809f-57cc-8faa-89593087d758', '0052be4f5cb73be7d7b6f7b077210e23ae31c5fad227946885445e0e63b69707', 'Ah9h',
    'Both Have Top Pair. A Has Two Hearts And A Backdoor Heart Flush Draw.'],
  ['BTN', 'BB', 275, 'Ad9h4c', '8hKh', 0.6184029, '8dKc', 0, '0231',
    '1d9e53c5-54b2-5641-988c-c494f153ecfa', 'ff6ea5ac7defcdeeec0a467835d33ee1eaaf5ef764260b78873ee789a395dc28', '8d8h',
    'A Can Make A Heart Flush With Two More Hearts. B Cannot.'],
  ['BTN', 'SB', 275, '8s7c4c', '5c9c', 1, '5d9d', 0, '1302',
    'dedeaa84-657a-56e2-ad19-cf3a6c990e76', 'e7e4601c1360573bc18443af7c7d93344248edebc7766814cf2a3267d6b8e358', 'AcKs',
    'A Has A Club Flush Draw Along With Its Straight Draw. B Has The Same Ranks But No Club.'],
  ['HJ', 'SB', 300, 'Jh7h4h', 'QcAh', 0, 'QdAd', 1, '0132',
    '161a5600-e2f5-577d-b218-8e6e0756a817', 'cb576a3a08a1e793e779b720ed9c82c8982826eb63ab69907fc67f920ec57097', 'AcQc',
    'A Holds The Ace Of Hearts On A Three-Heart Board. B Holds No Heart.'],
  ['BTN', 'BB', 275, 'AdKs8c', '9dJd', 0, '9dJc', 0.81111949, '0231',
    'cde41c1a-7c85-5471-bd14-4ba94f0f11b2', '7067c5800e7a45b75e2a85230d72ce251af525e16d1316dfbb14b0c5eda89531', 'AcAh',
    'A Has Two Diamonds To Go With The Ace Of Diamonds. B Has Only One Diamond.'],
  ['HJ', 'BB', 300, 'KhQdJh', '8hQh', 0, '8sQs', 0.99155627, '3012',
    '5ed946fb-f0cb-5893-be03-ae14842dbf5c', 'add8660234911120078f4cef6cab05d4d244b6a70cc1414f6ed4c40f9c10c70f', 'Tc9c',
    'Both Pair The Queen. Only A Has A Heart Flush Draw.'],
  ['HJ', 'BB', 300, 'KsJh9s', '9cAc', 1, '9dAd', 1, '3021',
    '701ee680-809f-57cc-8faa-89593087d758', '0052be4f5cb73be7d7b6f7b077210e23ae31c5fad227946885445e0e63b69707', 'Ah9h',
    'Both Pair The Nine. The Suits Differ, Yet Each Checks Every Time In This Solve.'],
  ['BTN', 'SB', 275, '7c6c4d', '2h4h', 0, '2c4c', 1, '0132',
    '0f7f39df-6e74-5fe7-b034-dea72421a37a', '9dd3a112b07c9611677c58c7ad826fc833a3511ab2506c499785fc210d1fd958', '5c3c',
    'Both Pair The Four. B Also Has A Club Flush Draw.'],
  ['BTN', 'SB', 275, '7h6d5d', 'QcKc', 1, 'QdKc', 0, '3120',
    '2d2a80e1-1111-5ad6-bb88-2d6385784d14', '93c50e9fbf95c4b366386c71e19be55dfc6c0aab013850e271c9c5ea86152611', 'AdKc',
    'Only B Holds A Diamond On This Two-Diamond Flop.'],
  ['BTN', 'BB', 275, 'AhJd3c', '8cJh', 0.93954359, '8hJh', 0, '0213',
    '6b4553df-1f25-520f-acb4-104e9ccd1860', '8524b2085f02ab71b352047fbd852b4aa5e3aa6ea7bb1d90bca419e114e548b3', '3d3h',
    'Both Pair The Jack. Only B Can Make A Heart Flush With Two More Hearts.'],
  ['BTN', 'SB', 275, '8c6c4h', 'TsJd', 1, 'TcJc', 0, '2310',
    'b55a4aef-5263-524f-bd7d-d770ff74936b', 'beaae49a7ac2dac1a2027e136c56c62dbecaae1f9ee9aecab1654f29af1eedf2', '7c5c',
    'Only B Can Make A Club Flush On The Next Card.'],
  ['UTG', 'BB', 315, 'Qh4d4c', 'KdAd', 0, 'KsAs', 0, '3201',
    '22b75d3b-ccbf-5714-ac38-a3db4b417849', '85467a3bd4f99e525b1a01f39a63f1e2fcc3bd09517a9b940ce9fe68c3be7ed1', '4h4s',
    'Both Have Ace-King Suited. Only A Can Make A Diamond Flush With Two More Diamonds.'],
  ['BTN', 'SB', 275, '8c6d5d', '4hTh', 1, '4cTc', 0, '3012',
    '5fb2656c-6b0f-5eb7-82f5-117e38f84184', '249baca281d12305dc90a3584e4146a061f275924c445739764426a811d6ed77', 'AcKd',
    'A Cannot Make A Heart Flush By The River. B Can Make A Club Flush With Two More Clubs.'],
  ['UTG', 'BB', 315, 'Kh7c7d', 'JcAs', 0.55629107, 'JdAh', 0.00173378, '2130',
    'ba19e271-c2cc-5445-a8f3-711bcb4135a7', '35b8cb548dcb846eb07648754cf5980ce2478b9dd0a098924cd3ccd87293fa23', 'AsJd',
    'A Holds The Jack Of Clubs Alongside The Seven Of Clubs. B Holds No Club.'],
  ['HJ', 'BB', 300, 'QcJs8s', '6c7c', 0.00136056, '6s7s', 0.85523876, '1032',
    '0e0ff8e3-548f-5e23-9526-d35926271ac4', '81630e9beb606ec42a8ea6722cff15c4691a392f1c0806960d1ab13b57708073', '7d7h',
    'A Has A Backdoor Club Flush Draw. B Has A Spade Flush Draw.'],
  ['BTN', 'BB', 275, 'Ah8c3s', '9hKc', 0.11314423, '9cKc', 1, '2301',
    '37cd7e26-1ea7-50ae-9a07-fa614f495dfc', '4049c1756b99e023c812ceaee27f0f27ec8e6995d7ee5075967aa86860f879e7', 'Ks7h',
    'B Has Two Clubs And Can Make A Flush With Two More Clubs. A Has Only One Club.'],
  ['HJ', 'BB', 300, 'KcQcTs', '8cTc', 0.0541844, '8dTd', 0.53695078, '1203',
    '46457938-3f74-5ee1-886b-2539273a9a10', '079e65627c73f9eb2e6bb22c43ff5d5ce8c70dbd81f5dab14967ba14e11b37e7', '8d7d',
    'Both Pair The Ten. Only A Has A Club Flush Draw.'],
  ['HJ', 'BB', 300, 'QhTh8s', '8cJc', 1, '8hJh', 0, '0321',
    '140e2fd8-8611-5680-9d8c-4b8b74c431ca', '8782bf362a1ee809559054f86d0d1bfa18d5744807b753abc4d02fd34bb8c11d', 'Ac8c',
    'Both Pair The Eight. Only B Has A Heart Flush Draw.'],
  ['BTN', 'SB', 275, '8h7s5h', '4cTc', 1, '4hTh', 0, '0132',
    '8a1d1d81-6c53-5bb5-87ce-b909677e40a7', '1e3f6d15a3930f97481da5dae2e222576f7ed3b3994c1d970d7c50f33deb0e13', 'AcQs',
    'A Holds No Heart. B Has A Heart Flush Draw Along With Its Straight Draw.'],
  ['UTG', 'BB', 315, 'QdQh3c', 'TdAc', 0, 'TdAs', 0.55372331, '2103',
    '232137a9-1759-57bf-87aa-18acc67453af', '7adb300788b6c983f896b416370d764aa8411d8ed17a22a2215f24f81e664a86', 'AhTh',
    'Both Hold The Ten Of Diamonds. Only B Removes The Ace Of Spades From The Remaining Deck.'],
  ['HJ', 'SB', 300, 'Jc8c2c', '6c7c', 1, '6d7d', 0, '0321',
    '64ec4fa0-f9d1-5655-838e-3afb5c6e1089', '08b744638f29ddc8f41c28369a4fbfff740dea15014aeb71792a1ed2297c5186', '9d9h',
    'A Already Has A Club Flush. B Has No Club.'],
  ['BTN', 'BB', 275, 'AcQd6s', '8dKc', 0, '8dKd', 0.9260725, '1203',
    '3d45916a-3985-52d6-ba45-84572ca923a4', '023f58d9188786c5f1f1535f74a785cc7187fed5df99cc5b883a5751b03d5fc4', 'AdAh',
    'Both Hold The Eight Of Diamonds. B Also Has The King Of Diamonds For A Backdoor Flush Draw.'],
  ['HJ', 'SB', 300, 'Jd6d4d', 'QsAs', 0.9467261, 'QcAd', 0, '1203',
    'c0532ccc-939a-5dd7-8de1-b6057f9ea927', 'df23df0eccc9507cf8ad6e1f4217af66e3c0019f9c4cf80424ef1c42cb009ee3', 'Ad7d',
    'Only B Holds A Diamond On This Three-Diamond Board.'],
  ['HJ', 'SB', 300, 'Tc7c2c', 'JhAd', 1, 'JdAc', 0, '3021',
    'f1d30573-ce56-54cc-9dbd-0af0e3d17997', '1d43493d470b8a9b4618a227e8f1996f3a2dccd61337c31f0b370d25e15d3f88', '9c9d',
    'A Holds No Club. B Holds The Ace Of Clubs On A Three-Club Flop.'],
  ['BTN', 'SB', 275, '7d5s3s', '4dTd', 0, '4cTc', 1, '1230',
    '48461580-e1db-5ff1-916b-7e72b123b0a8', '42117b6282d556ef823cfeb0847a17445c41e68841945318563c762bc29d77b0', 'KcQc',
    'A Can Make A Diamond Flush With Two More Diamonds. B Cannot Make A Club Flush By The River.'],
  ['HJ', 'SB', 300, '9h7h3h', '3dAd', 1, '3sAs', 1, '0123',
    'be4f6b4c-a43e-59a5-b493-208ff980bb80', 'bd5e94ffa63dcdd8b5cf0b7f2745bc9ef271bf89f1c603092db3c694cb4b61b9', 'KdKs',
    'Both Pair The Three. Neither Holds A Heart On This Three-Heart Flop.'],
  ['BTN', 'SB', 275, '8c6c4h', 'QdKd', 1, 'QhKh', 1, '3021',
    'b55a4aef-5263-524f-bd7d-d770ff74936b', 'beaae49a7ac2dac1a2027e136c56c62dbecaae1f9ee9aecab1654f29af1eedf2', '7c5c',
    'Neither Hand Holds A Club. Both Check Every Time In This Solve.'],
  ['UTG', 'BB', 315, 'Qs5h5c', 'TcAh', 0, 'ThAs', 0, '0321',
    '29a2a126-d8c5-584c-ae3f-f97cc3e8d228', 'dfd9ccd9b25acb8c5cc2062a891298200e23d657cae2c2d4cf9d13211808d29b', 'QcQd',
    'A Holds The Ace Of Hearts. B Holds The Ten Of Hearts. Neither Checks In This Solve.'],
  ['HJ', 'BB', 300, 'QcTc9s', '8dJd', 1, '8cJc', 0, '2031',
    '2ca909b6-e9d1-5c89-877b-bcf09044fc1c', '3c75b904c7f30c7bf845903bd3172b9920f9d258fedc6d0ca51b35ad3ad9f5a5', 'AsTs',
    'Both Have A Queen-High Straight. Only B Also Has A Club Flush Draw.'],
  ['UTG', 'BB', 315, 'QsQd6h', '4hAh', 0, '4sAs', 0, '1320',
    '34ebc029-f814-5a81-ad7e-5f7caa579cd1', 'e46a4229b6b212f6b171fdd6a9fb3408878a1cc421222663e6552e2cbf3ca611', 'Ac2c',
    'Both Have A Backdoor Flush Draw In Different Suits. Neither Checks In This Solve.'],
  ['HJ', 'BB', 300, 'KdQd9s', '9dAd', 0.13132948, '9cAc', 1, '0312',
    '1b2e043d-0991-5985-911a-7e80c4492406', 'da1524b56c0ff97d37b0d31761a18b87d74a2b31303d47febe8837a0c2eecd56', 'AdQs',
    'Both Pair The Nine. Only A Has A Diamond Flush Draw.'],
  ['UTG', 'BB', 315, 'KcKs7d', 'QhAh', 0, 'QsAs', 0, '0213',
    'e48f80e7-7771-5aac-986a-b0862c28d2b2', 'b542019316492eb174b44f5a7542d5516a8476aada5273b3beab47461c1b5fc8', 'Ah7h',
    'A Holds Two Hearts And B Holds Two Spades. Only B Has A Backdoor Flush Draw.'],
  ['HJ', 'SB', 300, 'Ts6s3s', 'QcAs', 0, 'QcAc', 1, '3210',
    'd56d3ef4-61dd-5d28-b1ff-415feef95290', '374f0bbadf7ac52d73dcec7ba5372eed3dfebd43893f12a740b0352b2e166cb3', '9c9s',
    'Only A Holds A Spade On This Three-Spade Flop.'],
  ['BTN', 'BB', 275, 'AsKd5c', '8sKc', 1, '8sKs', 0.24960386, '2013',
    'b7916857-7e01-57a7-bb6a-eaf806d1ab2c', '5181bf4eba407a0fb1e77b3391cab32daadac08435e1965e7bc7b0e178b33523', 'QcQs',
    'Both Pair The King. Only B Has A Backdoor Spade Flush Draw.'],
  ['BTN', 'BB', 275, 'AdKs8c', '9sQc', 1, '9hQd', 1, '0123',
    'cde41c1a-7c85-5471-bd14-4ba94f0f11b2', '7067c5800e7a45b75e2a85230d72ce251af525e16d1316dfbb14b0c5eda89531', 'AcAh',
    'Both Hold Queen-Nine Offsuit. Neither Can Make A Flush By The River.'],
  ['BTN', 'BB', 275, 'Ac8s2h', '8h9c', 0.88559819, '8c9c', 0, '1023',
    '868070a4-9ea1-5056-9171-0b73c2670a6d', 'e4796bf00e99a9d1316ab1a87a888fc8e4683f79198bb107f92fdf2c603c314b', 'Kd9d',
    'Both Pair The Eight. Only B Can Make A Club Flush With Two More Clubs.'],
];
export const SUIT_COMPARISON_COUNT = records.length;

export function suitComparisonEvidence(slot) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= records.length) return null;
  const [, , , board, a, first, b, second, , sourceId, sourceChecksum, context] = records[slot];
  return {
    board, sourceId, sourceChecksum,
    contextQuestion: `pio31:cash-002:${sourceId}:${context}`,
    options: [{ holding: a, frequency: first }, { holding: b, frequency: second }],
  };
}

const labels = [
  'A Checks More Often', 'B Checks More Often', 'Both Check Equally Often Above Zero', 'Neither Ever Checks',
];
const cards = text => text.match(/../g).join(' ');
const percent = frequency => `${(frequency * 100).toFixed(2)}%`;

export function buildSuitComparisonQuestion(slot) {
  const evidence = suitComparisonEvidence(slot);
  if (!evidence) return null;
  const [hero, caller, opening, board, a, first, b, second, order, , , , note] = records[slot];
  const flopText = cards(board);
  const holdingA = cards(a);
  const holdingB = cards(b);
  const pot = (2 * opening + (caller === 'BB' ? 50 : 100)) / 100;
  const positions = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
  const line = positions.map(seat => {
    if (seat === hero) return `${seat} Raises To ${opening / 100} BB`;
    return `${seat} ${seat === caller ? 'Calls' : 'Folds'}`;
  }).join(', ');
  const winner = first > second ? 0 : second > first ? 1 : first > 0 ? 2 : 3;
  const options = [...order].map((n, i) => ({ id: 'abcd'[i], text: labels[n], label: labels[n] }));
  const answer = options[order.indexOf(String(winner))];
  return {
    id: `curated_adv-002_L1_suit_${slot}${SUIT_COMPARISON_REVISION}`,
    gameId: 'adv-002',
    level: 1,
    type: 'CONCEPT',
    source: 'CURATED_SCENARIO',
    dataQuality: 'CURATED',
    evidenceDisclosure: 'Recorded flop frequencies with authored preflop ranges. This compares two holdings and gives no action advice.',
    question: `6-Handed Cash. No Rake. 80 BB Effective On The Flop. Preflop: ${line}. Flop ${flopText} (${pot} BB Pot). ${caller} Checks. Compare A (${holdingA}) And B (${holdingB}). How Do The Opener's Check-Back Frequencies Compare In This Solve?`,
    scenario: {
      isConceptQuestion: true,
      isSuitComparison: true,
      variant: 'nlh',
      street: 'flop',
      description: 'Compare Check-Back Frequencies',
      flopText, holdingA, holdingB,
    },
    options,
    correctAnswer: answer.id,
    correctAnswerText: answer.text,
    explanation: `In This Solve, A (${holdingA}) Checks ${percent(first)} And B (${holdingB}) Checks ${percent(second)}. ${answer.text}. ${note}`,
  };
}
