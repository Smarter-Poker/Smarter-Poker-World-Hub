// Trusted editorial ledger, maintained through normal protected source review.
// Cooler Cage and Tilt Control each have thirty concepts. Combo Counting has sixty arithmetic exercises.
// The complete exact questions and per-question rationale are in docs/training/reviews/.
// This is authored-content approval, not solver certification of the legacy catalog.
// Append revocations; never erase an approval or approve a changed fingerprint in place.
export const APPROVED_TRAINING_QUESTION_REVIEWS = Object.freeze({
  contractVersion: 'training-question-review.1',
  reviews: Object.freeze([
  {
    "reviewId": "review-20261209-cooler-cage-0-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_0",
    "status": "approved",
    "questionFingerprint": "4bcae706edd262fef460d8d18651de3bba4a9d0b4cbaba43ae5853e9432d89b9",
    "solutionFingerprint": "520a5ae424366a5176c413184fcf6ff6db59e7620722fb6a78903a2aebe16d1e",
    "sourceFingerprint": "592257ccb3cd7818ce19ed17cc19fc92096fb5a9ea3472fd950705523c16e45b",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_0",
      "rationale": "The outcome alone cannot establish whether an unreviewed all-in was correct. All four choices and the explanation were checked; this lesson certifies no poker hand or action.",
      "policyChecksum": "60260f32388d19804f376d6195c2c456c75444427eeef64a6612863f8861fbbf",
      "contentChecksum": "c4c4df7a8cf4ace051eaafc58bcebacb028034f9b14d08c45b1644b9d8dd7e14",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-3-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_3",
    "status": "approved",
    "questionFingerprint": "7bacebd22faf247736046ed0429e70510902b32309b99d9f5f6e8fd2425f42e7",
    "solutionFingerprint": "1916b9ebdab6a5ee272518e3dad8ca078878616e38dec09b183202f8c9953c6c",
    "sourceFingerprint": "38ef381347f2b6569c5311d640777302aeda4c36085b00fa47e182351825cd27",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_3",
      "rationale": "The selected answer separates all-in equity adjustment from evaluation of earlier decisions. All choices and the explanation preserve the unresolved decisions rather than treating adjusted results as strategy certification.",
      "policyChecksum": "92ed0f5cb93a60c7a97965d0eb118aae25dfe13c3cc9aeceda3b04edd8aabe51",
      "contentChecksum": "c75cc98d7fe0c8f4b11a3b25a734091d2dda2fb6b7a9cd4174710e26f7da923c",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-4-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_4",
    "status": "approved",
    "questionFingerprint": "207fcd0237549d3ad4e511e3cdb937477be70e201cf25e44e64d162b50a3190e",
    "solutionFingerprint": "4e6d02b2286121b89055376250bb8203395a92a066a705c31b6d869385fa96dd",
    "sourceFingerprint": "c789471e64ab5c1046da5f06c48c7f92e51e3c35d7092877bc089dbb14161331",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_4",
      "rationale": "The answer asks for the complete record and relevant probabilities. Neither the alternatives nor the explanation invent an observed frequency, a causal diagnosis, or a result that has not been measured.",
      "policyChecksum": "30224169b401cc3af6ee0684275dab30766be3ff3793f7dcd3eb2aebf11f59a9",
      "contentChecksum": "fd294acf41dd046412858ae39773a1fe64c746b5f364eec2f0e16ee6cdce9319",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-6-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_6",
    "status": "approved",
    "questionFingerprint": "4679b96e6eaae77dd6ff04f29a274cf22a528f5c415dfcffa1cd5be356b36537",
    "solutionFingerprint": "07664660274ad8d2dc6dae94876b11c96f7411f31d1c0a11d99ae792af4d0c06",
    "sourceFingerprint": "2645c6f108a93850d889c121787e2fedbef0ab780a410e565701ed90cd6e76da",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_6",
      "rationale": "For five explicitly independent trials with 30 percent loss probability and no ties, 0.3 to the fifth power is 0.00243, or 0.243 percent. Every alternative was recalculated. The explanation makes no claim of inevitability or compensating wins.",
      "policyChecksum": "6de3491b6513310326c56a40bfa5f914d084f3b7032a98886ad790c625ddf9e1",
      "contentChecksum": "ddc0dcad7080c0268db719cc1b552376c561579dcc8892e105d2d05a91c1b4b6",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-7-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_7",
    "status": "approved",
    "questionFingerprint": "c822b9207937fc2296ea578dde509666aeae6cdb5bec2b3adf83411f10ebfdc5",
    "solutionFingerprint": "aa4837a601ed8317d63e58a6b801131634c4370e5f94f4b53db5d8c2557ba114",
    "sourceFingerprint": "9a7c4e132b852aeca44109c4e27e64f84747169ccfbc9ed7ec1629d99c4906ba",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_7",
      "rationale": "The adjustment follows the explicitly observed increase in anger after retelling. The four choices and explanation permit constructive discussion and make no universal psychological claim about sharing a losing hand.",
      "policyChecksum": "a17d5bace22013af0ffa4a4df3d2442335b967dce9b5bcb15b620715320a4510",
      "contentChecksum": "e3766da5dc1eee1a4053b6c75a51369312559796ba0d509ebae075231c172719",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-11-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_11",
    "status": "approved",
    "questionFingerprint": "fcd4fe03e2282ceeb35964be38cec2309f9578cd4f544e3edc63cf7f41d0e06d",
    "solutionFingerprint": "3bf1d24033af8ed07f8a2fc7a83e10863011d668335ba02f1e868105d721df9b",
    "sourceFingerprint": "1ecc22994c25adc14162307f123ca0c87bc33904207f737dfda901cda60b45ff",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_11",
      "rationale": "The scenario explicitly states a personal stop condition and that it has been met. Ending the session follows that premise; the answer and explanation do not present a universal session-length or poker strategy rule.",
      "policyChecksum": "236ee5b282cc90e0ed3180925c199ff44d3c766a1d6ef3129e92cbea13fbd3bb",
      "contentChecksum": "0f0ac66f1cbb98c5de13d2093f1e329a50f14adadfe89a52a75e7f5fc47202b6",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-12-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_12",
    "status": "approved",
    "questionFingerprint": "bf0680852568c27dd2dd322cd2517ac18b8c3109c9fd509f7c68172ceda85736",
    "solutionFingerprint": "6b0e37f1942f7ab99210e3eccda824b72bb9f83a48206edcca1d30859e961b04",
    "sourceFingerprint": "1b34ff99dc464cb7c2199e3151b11a37aa7c862f4589c60a7ae54dbceb982ebb",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_12",
      "rationale": "The answer uses present readiness and existing limits for the next decision. All alternatives and the explanation were checked for the distinction between a settled loss, the bankroll effect, and a nonexistent debt or due recovery.",
      "policyChecksum": "c7456a9a7edf5cec0a5860db789401f4e4d6aa82e5dd43b6a1f90773035ff992",
      "contentChecksum": "00eb46671c60b4dd88c80c605dd5e56f066fde09a6944ab20c7569a17e4edffb",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-13-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_13",
    "status": "approved",
    "questionFingerprint": "f5e59360899fb0fc232cbe482836783cd2c734a869a38e6fca8bd354a20ad5a5",
    "solutionFingerprint": "5a2ecdbb99a3ecd7738a0d1dde8bce1536462f50c2c8b838d906cea27e4a256d",
    "sourceFingerprint": "2be6dd3a82034362529b79b791d76807891a3d7f522467be8c152f0ab99982cd",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_13",
      "rationale": "A revealed underdog winning does not establish decision quality without the price, plausible ranges, and alternatives. The selected answer and explanation do not certify a call, fold, or opponent strategy.",
      "policyChecksum": "237dc8d62c7053b6b719cee57a72008e247713780df1e01b8e4a667059f20f4e",
      "contentChecksum": "29f0592e0bde6eb64edcb44b39f7d34e02b5c51e527cfcc567de6dd921f9e234",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-14-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_14",
    "status": "approved",
    "questionFingerprint": "c647a9ecad0af5960eba8d7c760f58307c18f448764c031cefdc7ea4fbfdfd48",
    "solutionFingerprint": "3e8c328cec0f647ded1fd857c3e97f6726460f58d2ee799fd22125c6c94e489e",
    "sourceFingerprint": "15f654e9d5c29a7629c35283f37024dadde229f4ddc49621fad7934039d8768f",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_14",
      "rationale": "A brief factual account and constructive feedback directly match the stated conversational goal. Every choice and the explanation avoid the unsupported claim that all discussion of losses is harmful.",
      "policyChecksum": "99cf7c0da35d33af202d5085155028d774cdd4860c0547be84b86a9ade0b4e16",
      "contentChecksum": "893610d5241b649825b7fc3bbc733ad01454cfc97894563bc53289ad1928f45c",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-15-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_15",
    "status": "approved",
    "questionFingerprint": "da2ff63b77cb8b0af03eebe4e8634c37ff117f3da6f3cc98248cd8edc164db6d",
    "solutionFingerprint": "db2ab0292f4abc081f4e742cf8b5e9e6e533e561594fd7652529f1fcd6c1970f",
    "sourceFingerprint": "491d8cbba4d1824177b767ede1930ad7eb1644fdd9f25f473943188cedce7efa",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_15",
      "rationale": "The hand count, pot sizes, and equity distribution are missing, so the gap alone cannot establish rarity. The answer and explanation also avoid certifying strategy from an adjusted line or predicting a compensating recovery.",
      "policyChecksum": "9ea318982f0ef98136e17ea2a28ae041e4b51955e54fb8d1cdb143e3113475bf",
      "contentChecksum": "edd64539237761257aef431b2e65170125b2cfbac03aea2f95b7268a0dfe4f09",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-16-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_16",
    "status": "approved",
    "questionFingerprint": "70f182c5c781fc0a960297648f30f75c68e3e0c2aca07c749c59aabcdc60f951",
    "solutionFingerprint": "21dd539a930014f49ee3e6c03fc5e36059ab26d58ea8ab0efe2cf05a91fb58d5",
    "sourceFingerprint": "96530df50fbee0bb7a51e03cde6f65f2b09f41728ccc2ae633b1286a556a9ad6",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_16",
      "rationale": "The selected answer requests decision-time pot, price, plausible ranges, and game rules. All choices and the explanation were checked; neither a call nor a fold is certified from a strong hand name and losing outcome.",
      "policyChecksum": "5be6c64a52e10697cc819a8b3284e1db669a52f3193e4d20d1d25377a1a8c9c2",
      "contentChecksum": "7c6ff04cded32fb0683e9903a88edb81af92d6755fd8c3eef2acf42cfa0c210a",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-18-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_18",
    "status": "approved",
    "questionFingerprint": "3c3f7130cbbff044b3190a357bf2477d0b93e8e7fa616ce94521ab9835cac2a6",
    "solutionFingerprint": "7a0b3bebe13dfef44618db122afb152d42daa89f6a452fe6c4aefe25a01ef256",
    "sourceFingerprint": "bd469487d678d7ce13e7ed50a656086dee46fa12eeb3d587a27c69f86b2bca26",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_18",
      "rationale": "Consistent review criteria can support different priorities when bet sizes, effective stacks, uncertainty, and learning value differ. The answer does not infer identical decisions from similar boards or mandate equal review minutes.",
      "policyChecksum": "8efe5bcefac69209f9f6d6f04830ee097e421530ceab215a7d80026ef32d93e7",
      "contentChecksum": "cd9dbda746c52788f75952b2901c00f741da85c777678aabfb3c111748da12eb",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-19-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_19",
    "status": "approved",
    "questionFingerprint": "e3b36d54d19a29c12da6bf9bf3c41b3abce1858cb9a15dae7107f1e1b09ed06a",
    "solutionFingerprint": "5850f6e3c36631dcdfc000722b06b1a85e3c315572185858b8860f257b09cba3",
    "sourceFingerprint": "95de1b86d492176e0329e0c9b3cd3bf2a297ccd5745b2eef7a5560f0dc16ef1e",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_19",
      "rationale": "A readiness check is a modest purpose of a pause. All alternatives and the explanation were checked to avoid a guaranteed physiological reset, fixed recovery time, or changed card probabilities.",
      "policyChecksum": "7b014a0463f4adc91202dff09f3d6b7fbdc52e20d3b2d6aebc1175533f78292c",
      "contentChecksum": "2b70bd881b8530684e5b36b5c52e88009233e19b71e8be0ad5c23f67b21a70f9",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-20-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_20",
    "status": "approved",
    "questionFingerprint": "10ff678e49d7406dc700e23103013053e33cc1b8343ddc3f091fcafb7d61db73",
    "solutionFingerprint": "4618abe8a1fa933b58984c584c62dbc2ec9bc9b852d884baa2757fc42b77490b",
    "sourceFingerprint": "67b91900a8ae260d73663541777e3636c800bc50cc81d7bf9b4a5ce83849da13",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_20",
      "rationale": "An independent event assigned 20 percent probability can occur. This result neither raises the next opposite-outcome probability, disproves the model by itself, nor proves that choosing the underdog has greater value. The initially ambiguous distractor was corrected before acceptance.",
      "policyChecksum": "e560545bdf64c9c3a679cb8c08a9bc412dbf7872dee13d9721c163cbb9245f73",
      "contentChecksum": "fba97ed9e14d585f18f040b3e9e388c3afa5a24edede7201bdb00ee1580c5df9",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-21-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_21",
    "status": "approved",
    "questionFingerprint": "48e01c056bab98e852bf280e406befc9db4f1651e61b0210cdd6c56f9468f882",
    "solutionFingerprint": "9d6b47abd66ee46618703cfd0c123f36203419fdabccb505dd0fd61d632d8704",
    "sourceFingerprint": "f1c30b463300b8faa4a1a88479e944386cd36c20890f02da28245c39c7ebc5a1",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_21",
      "rationale": "The answer compares available actions using information known at the decision. All choices and the explanation distinguish actual-hand equity and observed outcomes from action value against a range under the relevant utility model.",
      "policyChecksum": "a88f08a9bfb10c9b3cbfc80afbc380c064bf712ddc309ae9b1e2c4c95f339072",
      "contentChecksum": "45be3fecc0836fff5c6cad3c261c498ab2b97cfd23b5667bff3631d16141e679",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-23-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_23",
    "status": "approved",
    "questionFingerprint": "5f98a47599f6cc1d89c7c7c543c2705813a80c90c7de19fd146d1f9cefa20a59",
    "solutionFingerprint": "cf0f9a3ec57874dd63ceb4641eab2365eec5fa66dee349d82c9af1acb9224b8a",
    "sourceFingerprint": "a390fdb8852b47b65343ad1719758193642571a24380606edf305b5c07e57e2a",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_23",
      "rationale": "The answer responds to the explicitly observed anger and distraction by checking readiness. The explanation makes no diagnosis of emotional suppression or prediction of a future outburst from a phrase or facial expression.",
      "policyChecksum": "510d5a816812d0c5c6016fd45f47180ec28b5b816f43fbda17de499ae8a953d5",
      "contentChecksum": "f82f7fc4a0d4e2d9d01de28bf448edda3380e2e2912d6e83f051467f97481fe3",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-26-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_26",
    "status": "approved",
    "questionFingerprint": "2d717eac5bf191b366db9b214f60eabb3bcdbc21539740d29553a6cd8b5aedbc",
    "solutionFingerprint": "56038c8216314546012908777db9fec1e5dc1727c044444e1442bb3b1bafd066",
    "sourceFingerprint": "d35d07fac23be621cc5b4ebbea1b6bcc0d170df5a0827fab05a58610facac2b8",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_26",
      "rationale": "The scenario supplies an explicit written three-buy-in limit and says it has been reached. The answer applies that commitment without presenting three buy-ins as a universal bankroll rule or hand-strategy prescription.",
      "policyChecksum": "238990c425010b16ef0e6ee42a07e118de6d480e819676bb7be914ebed5806ed",
      "contentChecksum": "7f34b6ac41aef71a9d03dac7a6d80ead3f9730f4024bfe9cb6006367f15945be",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-27-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_27",
    "status": "approved",
    "questionFingerprint": "c708c4ef78538d882e88cedfd91e1b769cd18b7eb9e6cea6aaeedbec4887acc9",
    "solutionFingerprint": "15cc21d80373a5a35c2f359c20052df691685d9130b1c23284ab0ea11baf1f1f",
    "sourceFingerprint": "5c538330c46173bc936b8efc7d67fb77ac712c5ffaf2cb0c9bb5e0ba29827b8b",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_27",
      "rationale": "The note separates observed facts and reaction from the unresolved decision. The selected answer and explanation preserve later mathematical review without prematurely certifying the hand from strength or runout.",
      "policyChecksum": "f8bee396703898db9ca866f9559bec557edb9c38ed338e4e473e1dd460d9789d",
      "contentChecksum": "4998a5b8d4ac4a26220b9e444273266186b81e749fe98df21d46065efd7244f7",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-28-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_28",
    "status": "approved",
    "questionFingerprint": "191dd1cdcc5e8afb683346cfd65b25c290e62f86a3d9379dd1435a63159fff54",
    "solutionFingerprint": "1579b3d3d9c520da6aaf11b8ef29982933f50bfb883d2326d0e4fec723259d6d",
    "sourceFingerprint": "dc59d473f70256814c473e126422fe58fef83e18f7d73dd34aac14049a501cc5",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_28",
      "rationale": "Disappointment alone establishes neither a strategic mistake nor its cause. The four choices and explanation keep hand review, current readiness, and limits separate without inventing a psychological diagnosis.",
      "policyChecksum": "87a85ad2b90cda016bde5c8a02563df0ee2ab995c34b8595a17af5b375bea3c0",
      "contentChecksum": "ae694145021f136ca43ba0115c0f2973eadff4f50b8d58a943a4289076fc8045",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261209-cooler-cage-29-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_29",
    "status": "approved",
    "questionFingerprint": "25180de2085d06f09e809b45fc0612f7905ae73d9373853915d8e8ea4a4a30af",
    "solutionFingerprint": "57fe566c719034edbd38f784494bad90115b9e3884222c4608f4a418985e7632",
    "sourceFingerprint": "2cc2bed14b7866e5cdc2880e4ec7e2b5c64193360f774995625ef2caf3a64d4d",
    "reviewer": {
      "id": "chatgpt:/root/approved_pool_review/producer_export_boundary",
      "name": "ChatGPT independent authored-content review agent"
    },
    "reviewedAt": "2026-12-09T19:28:40.452Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-09-cooler-cage.json#psych_psy-003_29",
      "rationale": "The stated distraction, recovery-driven motive, and unchecked budget support reassessing the plan before another buy-in. Every choice and the explanation avoid a guaranteed recovery time, loss-recovery promise, or prescribed future stake.",
      "policyChecksum": "ea2644d32870ad94bbd5f3e04881d4106eee8628522a576888c05788a2916442",
      "contentChecksum": "b241e3e2866a7e97e01a0d2b0f378bf58470a162666d34cf2c927d6a78c2b975",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-cooler-cage-1-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_1",
    "status": "approved",
    "questionFingerprint": "89014231dcdbc11a423e15dbe84809ca5fca1386cd069448ea352d49c6e974de",
    "solutionFingerprint": "ba5847e35bebbffcd46d3dc302069ca00171f034a1f5fb3bd8eca7826559f3f5",
    "sourceFingerprint": "fd0f77aa915b1009d4ea70d0e60955e5256c30203c309fd2b031b7f0e25c7763",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:03:26.464Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-cooler-cage.json#psych_psy-003_1",
      "rationale": "The prompt supplies exactly 44 equally likely cards and two winners. The ratio is 2/44. Using one counts just the realized winner, 42 excludes favorable cards, and two possible players do not imply equal probabilities. No price or strategy is inferred.",
      "policyChecksum": "561ce60e22925aaf8d8b62f3f0474ef74ae9e62830f0b6ebb2284e915385e702",
      "contentChecksum": "446f8fc969b809280536a9c91a8db62311595ee5f1498fa090a2a4b533c0aec2",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-cooler-cage-10-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_10",
    "status": "approved",
    "questionFingerprint": "d5f23eb6805e8400b66d9e19e73b995bde07b494b376c02e383d062c480e9704",
    "solutionFingerprint": "2421ad55022f8f1574e136f9f1fb56df41dbc59356e083a7c093ee9c0e5de209",
    "sourceFingerprint": "31c3f1b420ded9f62911aae4856962089373dd3abcd0f595ed448a0035db32f2",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:03:26.464Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-cooler-cage.json#psych_psy-003_10",
      "rationale": "Each independent trial has a 1/2 loss probability, so the joint event has probability 1/4. One half describes a single loss probability, three quarters describes at least one loss, and one eighth would require three such losses. The explanation avoids promising a particular result.",
      "policyChecksum": "d99d0608c01680a8c5b82fa3ca2e6f1f3f989160abc2f1cca07307e9d6a1a3c3",
      "contentChecksum": "83f7b00f62ba49e1c30d14c90a70ed59c56a5905f63a72096c8d2abbb345d411",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-cooler-cage-17-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_17",
    "status": "approved",
    "questionFingerprint": "0ac33fb01c17765d0c169b9060e24921897762913e61138bb7c5b20bef61ca91",
    "solutionFingerprint": "d7e4f8e74cfb5575f35d54d39d21696f9fb9a0800b4538df11fda523a1a04025",
    "sourceFingerprint": "079b916753ed5cd63b27e8ef55797663edf282339cff3b1256dc6ef7b578694b",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:03:26.464Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-cooler-cage.json#psych_psy-003_17",
      "rationale": "The rules specifically allow confirmation by the dealer. The preceding pot and historical opening size are unrelated observations, and visible chips may omit part of the action. The question asks for verification, without prescribing a play.",
      "policyChecksum": "ffa3ec17916ecd05033dc822d45a657e0b159476bc353948fddba273a414c46b",
      "contentChecksum": "bad6d5884528c57e5540aae9b81d2b60baf9db4987a4ff6b3fa6d865fd44ca4c",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-cooler-cage-2-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_2",
    "status": "approved",
    "questionFingerprint": "0867f2d0674bc33839b9916b345e724e228c8be246842ce6d3e451ee3cb6de8c",
    "solutionFingerprint": "588fc1fe513432d28bacdcf4ca13043dda99cef3bf2336c441514bbfbbd27b6d",
    "sourceFingerprint": "2a62cf4a5fab38b93c319caca591c680bb8483db48e2cdfa0856b4f0a964aa4c",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:03:26.464Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-cooler-cage.json#psych_psy-003_2",
      "rationale": "The two net changes are +80 and -80, whose sum is zero. Adjusting a monetary record by subjective distress or omitting either result changes the quantity being measured. The explanation separates the note from the arithmetic.",
      "policyChecksum": "70cd353a92423606c3471f37ba586f0a8f5b9480f6d9347d9a11bc8a8374cdcf",
      "contentChecksum": "381fd7e11042d1eef0aa1438a72fabfd90bfa264197c861b9c8c52394947cc6c",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-cooler-cage-22-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_22",
    "status": "approved",
    "questionFingerprint": "a7fa33b192d91ed25034a36c49b05361cd4d0a470b23f6b7dd896d01b3612b82",
    "solutionFingerprint": "0bd8c743254a6c761f516447f94cfed7c13194bfcfc845c623986772ca561de3",
    "sourceFingerprint": "aee7a3225ffd8d6841f5d52aa740502372ac6846400ebd82ae07dee1349d31fa",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:03:26.464Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-cooler-cage.json#psych_psy-003_22",
      "rationale": "The requested fraction uses all forty hands and counts higher sets already present on the flop. Restricting the denominator to losses or raises introduces selection bias, and all river losses include other causes. Counting a hand once handles multiple opponents.",
      "policyChecksum": "b3cd7fe2e10e8e00682724ec5b546a8e63f7a43e64e22cb94c3391ec0e67b170",
      "contentChecksum": "66827a55412f6b6116d1f6e1fa73906d8e5fccb1a4f920d25c52c3aa4825bcb3",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-cooler-cage-24-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_24",
    "status": "approved",
    "questionFingerprint": "8f19a3bc8bfe249522758c3bef116be0689c99d1aa211cb15c6032fa225785d9",
    "solutionFingerprint": "510af9686a944b9eed817d036ff64edf9f1fe42775303dccfb95a228323e72d9",
    "sourceFingerprint": "0b3db66a12bc0c83fada6bc1975145acca62c442cab8f768d8394ab153a24381",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:03:26.464Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-cooler-cage.json#psych_psy-003_24",
      "rationale": "The coach requests an observable condition and a concrete action. Missing the action and asking for clarification supplies both. Confidence, control and fewer difficult hands are goals without a specified response. No emotional or performance outcome is promised.",
      "policyChecksum": "cd74421c7b827792aecd7b6336b92cf40f5d373a3a954cc90bf0bfa06d803c84",
      "contentChecksum": "dd38a97d3e2516f57f0ef0aa58ebcc8d041de1d0c7d4646fe3d4057e2aed68a2",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-cooler-cage-25-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_25",
    "status": "approved",
    "questionFingerprint": "cb730fb2c10281e5d777fcb3ff84f86eeaacfaf8a74506328879d22e54edaa3b",
    "solutionFingerprint": "87c58b2ca73c93a2bf7effbbf2aa986c50f5817126292177635c3af318b372f6",
    "sourceFingerprint": "f69c4d2ad5e1ef68cca2caf86b39142d67eeda1ee17ff4d3e9bc600be5b993b9",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:03:26.464Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-cooler-cage.json#psych_psy-003_25",
      "rationale": "Accepting a settled outcome while examining the choice fulfills both goals. Skipping study discards the learning objective, and winning chips back or obtaining agreement adds unnecessary preconditions. The explanation leaves the original play open to review.",
      "policyChecksum": "a9e6dda376a9d9c638bb358365bb6c0e2f78570f9f268f524be42dda6b3e0952",
      "contentChecksum": "d909d9df4aa11c36f5d4185ffb752de83f7e9132bf21aad4f55e1ec404202dee",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-cooler-cage-5-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_5",
    "status": "approved",
    "questionFingerprint": "51f6c88462eb9b057ce9006c04aed8592849cfdacacb2abad1d0f54133795823",
    "solutionFingerprint": "e9ca003eecb1b963327b44022077b6131c0433fdc688816e03af71876613a0a4",
    "sourceFingerprint": "c357d1277a5f6702fb2edc631f9bdae5096ea50e26e7681b905c79e589969e82",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:03:26.464Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-cooler-cage.json#psych_psy-003_5",
      "rationale": "The recording explicitly shows the request to sit out. The player's focus, concealed anger and private judgment about the decision are all unknown. The explanation limits the inference to observed behavior.",
      "policyChecksum": "cd332da464d827dba4d175ac768b5291ecc3d9ebb48ee7d0483a4209f4d36fb5",
      "contentChecksum": "5be6697189fce61c4012c54cc3f1fd86b75c6ed484d04a74f88d2cabf61f5e91",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-cooler-cage-8-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_8",
    "status": "approved",
    "questionFingerprint": "90587dc21b2363658495ea80a36ed025cea6d62419ec3989dc88c67b7b6ff233",
    "solutionFingerprint": "ef949b6ff58caf86d24681847d285340768e9804e9d8328a0370b6a273a260cd",
    "sourceFingerprint": "5909c811469cc035e923fc90cb7de107fa24c93e52cc5dd17b40e8a88919002d",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:03:26.464Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-cooler-cage.json#psych_psy-003_8",
      "rationale": "Under the group's stated definition the full house and four of a kind qualify together. Pot size is immaterial and neither river order nor a bad turn call is supplied. The answer deliberately leaves strategic evaluation open.",
      "policyChecksum": "0446deda41f55a4ffb584d04f259520c82d419a0468330a8cbaa9d773a256071",
      "contentChecksum": "90c747c0f84e3961f073822be5735d03295ba52cef34ca8b742be3d57636f1e3",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-cooler-cage-9-v1",
    "gameId": "psy-003",
    "questionId": "psych_psy-003_9",
    "status": "approved",
    "questionFingerprint": "b6fd56d36df0d4d4e311331b1bba3d3cdec0e579c80c4540a406293b04912990",
    "solutionFingerprint": "2610b47c40f4307115a7d2526455fb18a1f3ba7f003c8ed37a5afc2ee3695a50",
    "sourceFingerprint": "32a212d95dad517f524694291a849b0ce3aebc4444dd1a077d39cb096c1fce56",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:03:26.464Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-cooler-cage.json#psych_psy-003_9",
      "rationale": "The review demands that both the river and the other holding remain concealed. Hiding only the final pot, only the holding or only the river leaves at least one explicit spoiler. The selected control hides both before the turn decision is reviewed.",
      "policyChecksum": "7e1b5b8ccc071d82e9206e768bdbead269775444dac192b77530b4bddb9317fb",
      "contentChecksum": "d01356b173555c0976cce9eb97df10d8feef9fbd6bf3311e31f200042e52a325",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-0-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_0",
    "status": "approved",
    "questionFingerprint": "8bab3b1cd1aa8998bc68f7873c19c66fe50487111add3b33e092908cf18f83a1",
    "solutionFingerprint": "801ed90d277498ca60533ff4a3e168dc09ba5427f617b0c819e6b1a4f2ef57b4",
    "sourceFingerprint": "eed1913d696e6b0ec774be3cfe439d13c92c4216f98d9b7663ee9abc5b0316a7",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_0",
      "rationale": "The scenario specifies breathing and labeling. The other options change hand selection, pace or stakes without either step. No recovery time or physical effect is promised.",
      "policyChecksum": "9e9fda7eb78180e3042a9b1f0a71b630c99a9b120c4e6a8695eb92641ac2d6e4",
      "contentChecksum": "3c0385f97cb458e1c8bcdbf2f13cac797fcfbd9a751a9c57d4fed9fa94941cc1",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-1-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_1",
    "status": "approved",
    "questionFingerprint": "90adcc3577a13671b1f7ae97f7feb5da37bedf03a5ec0b1d9e2283f008a3e062",
    "solutionFingerprint": "3bbce12eb1dc59df7643ee4b2ec79ffcada5710d2ca9e8b5499b698dda7ddbb3",
    "sourceFingerprint": "af84ec5bb12148cc936b61196c647ebb46ff0fee15212de35faf429f41b92062",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_1",
      "rationale": "Staying calm is a goal without an executable response. Predicting losses, counting wins and reconstructing possible winners do not specify a rehearsal step.",
      "policyChecksum": "15a835ce427648bc2b12ef47cd36c3890eb2a4e40378f6f5abf6690b3c8c3ec4",
      "contentChecksum": "0e22a32b874753a6a8bf3cd45dee383a52731b8bf042f681f6e1c64569a25cdf",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-10-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_10",
    "status": "approved",
    "questionFingerprint": "a80304a0557ee4ed038ea223b290d25e3e09e550e37878fd2ce0a0050d78da4a",
    "solutionFingerprint": "af358fa65b18b0452056b31690e66b2dc40e5e4a673edbb8f878bcb1857f3c94",
    "sourceFingerprint": "4586e20d4bfc227a6f83345c2d400fe7e8425af35c2fbe205b28ac23c89fbd53",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_10",
      "rationale": "Only anonymization holds the strategic facts constant. Changing price, holding or player count alters the actual decision. No conclusion about calling is claimed.",
      "policyChecksum": "3146db54c70eb48378da86d2144aa40df5962e3fca6917aff49ede1f48698ce7",
      "contentChecksum": "c4a646e4c37046c56bcb3ab060b376c0f2a1153bdf24c5b050e5926c696cc499",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-11-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_11",
    "status": "approved",
    "questionFingerprint": "c126fc1ff325fb668ab00d6a600d1cbaa88bc01d919cfff44dc0ebbb42178ab5",
    "solutionFingerprint": "37bd2767dc2ec5f9286785c54f2c46e7a57841cef61806eb7b9eaef5aa7860f3",
    "sourceFingerprint": "1140bd24d2ed56748977995b6c33e7f762719a3b5278ec0d8bc32d1a008fbada",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_11",
      "rationale": "The results cannot prove intent. The logged winner and consecutive losses follow directly from the stated record, and seeking further evidence avoids claiming unfairness.",
      "policyChecksum": "a93e87a927e89fb0b6ed746ccdfb9a37717343afbfa664138c3a9d19b1de305f",
      "contentChecksum": "5c51617cf3ec9bb7ae3434be5a672e6172d4f41f010f81b6ee3051d712ff85ba",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-12-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_12",
    "status": "approved",
    "questionFingerprint": "a703c831d5fb5fa6d15445788d1b64b47f0f8e0704b6c861a86126696bae5789",
    "solutionFingerprint": "87b3d864c57b0f616998072e9ca4b959cdedb4aaa37eba64e7d0ced04e779ef4",
    "sourceFingerprint": "a22f4bce4ca07f00eb929368daf877c3eac9779535117a3deeb55aec869f7db9",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_12",
      "rationale": "The answer has the required event, reaction and action. The alternatives list only outcomes, feelings or actions and cannot reconstruct all three parts.",
      "policyChecksum": "9c071c85a2f93f04b69daeb65229cf2ba4c04b68452b69bab423f575e0bd36f0",
      "contentChecksum": "cd8133a7776cb6a392eb12866b17c16652333b006735ab19a85871a8f64431e2",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-13-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_13",
    "status": "approved",
    "questionFingerprint": "ab2e55d40cff910562967ac1d014a459192fb23518bb0fc3538c78ea92818483",
    "solutionFingerprint": "dda6ed98dc6e061b6df973e47c13a716c81dcea98c2151bbdd19cf9d42bfc8f2",
    "sourceFingerprint": "8358680f3c3744e954e94328fdf2ae26168f2063cfe75bd20a79b41b9040e9fa",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_13",
      "rationale": "6/20 equals 0.30 and 4/10 equals 0.40. Alternative rates use wrong denominators or an incorrect conversion. No causal or strategic inference is made.",
      "policyChecksum": "82ef082275ef992829f4789187d91d372bd38a2ef90b89811cbabebb27f878f9",
      "contentChecksum": "a2f5e2cb0072466597225677653714fc22295c961ad0d23f2d3fbc60c1377166",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-14-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_14",
    "status": "approved",
    "questionFingerprint": "4e3a0cbb848c22d79d3599b85babe0e5d184311d9589c7f177bd011e6a7f6a88",
    "solutionFingerprint": "1a7e4e695e18c31dcc25e0710220b9a704a09e0b4dd229f6e8309577e4f6f81a",
    "sourceFingerprint": "f6a337e94893645ed5b02ae495bd3abbf9a4d23a7e1954c81cdb294030ad4108",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_14",
      "rationale": "Pot counting is the recorded omission. Seat, showdown and opponent name checks address different details.",
      "policyChecksum": "4b70f6cd28f4871864b640c3982303e314920929cd15432fdc0c54543c23bac1",
      "contentChecksum": "0bfcf76bb0c78f78a008d4769ee0c71310bd689e829b6338dca0a395dbb2a681",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-15-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_15",
    "status": "approved",
    "questionFingerprint": "33bb5f6899d198f6d1d304e2a5db967ff460490d24eef389d18e106b5821eaad",
    "solutionFingerprint": "1f6f0805853205542b008be8ee0f9bd9bda4de5cd78e284ed62f8bc09d3831ef",
    "sourceFingerprint": "ddd491429e369b6e2b79609882a5b4edc5a08ed36947ac6994b13dfc68f9281a",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_15",
      "rationale": "Only omissions per decision address the question. Speech, outbursts and hands won can vary independently of adherence.",
      "policyChecksum": "76f0335f29e15ad02b63d25bfb7fce392588c36999f9ac6a2ccb3c3d0b285aa1",
      "contentChecksum": "644250aca352b2aa92172cc8ed6e9297ff8f4eb71777eaf9ca266133e74854ea",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-16-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_16",
    "status": "approved",
    "questionFingerprint": "6c5b0047a3af7b2de34051c0862882fcec400202f82c55200ee816948e1f727d",
    "solutionFingerprint": "fbd2e342dd434a53b34a2f27f7d86ad2c23198c6ed0dd190bb0d33b759547a16",
    "sourceFingerprint": "0ce492ed3114b3027323f3a01158c807fbc046498310d9a055186579d02d0425",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_16",
      "rationale": "An inclusive threshold is reached at 7. Six is too early, eight is late and a second reading above seven is neither required nor present.",
      "policyChecksum": "784f47287d2027b149a028157a78b44bef5b14464f776966574a32826879dcf9",
      "contentChecksum": "74cd43ef373f276ecedda979d16e22c14e6745cc280bb87bf7043a6a1d1b240e",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-17-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_17",
    "status": "approved",
    "questionFingerprint": "4f683771f1d84796afcdf610c22e055fca001bf1de9df2a59e4d23f5da1a797a",
    "solutionFingerprint": "9fefdbd029a4e70601d6afd48115aeae115a5ef84a453a1b25467dba9959e82e",
    "sourceFingerprint": "a0944c4725eda17ebe5f18be1e14af56d0c1da77698f4d638405485af4602eee",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_17",
      "rationale": "The one-to-three table change is stated. Stakes, opponent behavior and planned length are unspecified. The exercise warns against attributing errors to one cause.",
      "policyChecksum": "698bbc5c1fe4df336df50f44bfb8e1cad0f20a644df72da158cebf008306c9a8",
      "contentChecksum": "8a53bebc747cbe5b1d08a782a140205655710fd44ab86f8ef145c691ab1c379a",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-18-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_18",
    "status": "approved",
    "questionFingerprint": "d9c0c17e2a9c7f64b0ef314e2c6564e224f349d9b15adf60e04e1076d2f8b963",
    "solutionFingerprint": "2278237bb4127e71e94282e1ecd267682c193ca47757a6b5d96ce8a79b14dd61",
    "sourceFingerprint": "5f46df96d736d4390c9ab464931dec6b3b5f188e36145dd6e1ef59e25df9379a",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_18",
      "rationale": "Every alternative adds play beyond the stated end time. The answer follows an unambiguous commitment without prescribing a universal schedule.",
      "policyChecksum": "a219bafebad15dbaa9d5b60ed65dbc1cdbd216fa240006050c431ae7bbaa9249",
      "contentChecksum": "fdfbbd5c6ba41c680a96c5362b3482a83822b6b94b912ca8ebb402e5277f07da",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-19-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_19",
    "status": "approved",
    "questionFingerprint": "4765c77e72339e7ea8ee148078c986bd511f123f38c4078fb0fcd020a4d3988e",
    "solutionFingerprint": "9e6bf9dde62866a673c8131d514a7adadec54794164c970110793f05d8a2014e",
    "sourceFingerprint": "140f56e317aee8d1d740201d6ddd0b153edde2109e8e095411b68302ccdbe582",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_19",
      "rationale": "The first complaint is observable before the omission. The other choices use end-of-session data or reverse the observed sequence.",
      "policyChecksum": "d7e6a4b750c96e0be6c9f98c47e06805aa2a136fc03b9e8dece41e917234588b",
      "contentChecksum": "9fce5d290d84b88822aed36afe2c43a4c8c308cfdb1e8ca778dfc92342276c0c",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-2-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_2",
    "status": "approved",
    "questionFingerprint": "6a10368d3e1e9f4cb43263c67643eb23e00bcf62020f311fb4bfd98a91c75c15",
    "solutionFingerprint": "eb731798d19a1b51453431bdc3fbaf9f9687618d1307e63d7f8552e6ae756a5b",
    "sourceFingerprint": "50f7b15d5ba8ba5a56ff34d811697153598b7ae02ff469be59178fd722eb2f05",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_2",
      "rationale": "The supplied observation order establishes 8 PM before 8:05. The missed check itself and both later events fail the before condition. The cue is personal, with no causal claim.",
      "policyChecksum": "c0f8c96b55df58bf8671c7edde1ef58ac2eab9077639ee05aa6a1002fd98f257",
      "contentChecksum": "4023dd2488291099bb69cbe0ec24520fe5d419fbaefab85ac77a82cde15eda6f",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-20-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_20",
    "status": "approved",
    "questionFingerprint": "f388e37e7e98d353f1cd274cba8b05b089c4679459f6c0403b9c745eac5bb044",
    "solutionFingerprint": "a0a1d9a4e10378db51afed118b32869760bd31b1096e7dbf50ae25241ac5d08a",
    "sourceFingerprint": "7ef3b57024c77bba40c9a399ed29a4ccc50de932a7d17dea58c6ff197c9f3e3b",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_20",
      "rationale": "The prior decisions are explicitly unexamined. The other three alternatives simply restate the net result or recollection.",
      "policyChecksum": "5eab54f6a0531f0f7aba2bab51607354529bff6b43f7fe0a1a3bfe15fff77ec5",
      "contentChecksum": "be66cbacd1931740b24a5a687c6a586f0411e759c95a97c96efb458bccae722c",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-21-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_21",
    "status": "approved",
    "questionFingerprint": "28e1765ec56223469461b27103769623bbbcdfdca6b7dae93f3def2e091e9c03",
    "solutionFingerprint": "e9aa31f714fac06dccba2c242d9f459e9efe53e7772b687cc3b81af8528f66f2",
    "sourceFingerprint": "d4d5114944717f46d326c69523d95478fabeb2196dbd51c1883034e2867a4fea",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_21",
      "rationale": "Two test cases with verified totals test the required skill. Elapsed time, session recall and balance checks do not supply either correct pot count.",
      "policyChecksum": "053f61dc3fc2d7b9b9126198376bae62c8d9715bec1b3749a07282c022be7678",
      "contentChecksum": "b4b4de57a38b1a540a3fa1ec5a7f58e263104f88aeaeb770349bb4b831129975",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-22-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_22",
    "status": "approved",
    "questionFingerprint": "faeb4fc34455ace67066679be9a3b858a9d14a06998261c32e0109212300697f",
    "solutionFingerprint": "945967ce6479965223db77189f64d9315ec0105e1ca6e64a0fe349de0f2321ef",
    "sourceFingerprint": "a05a9aa9e36d27471375efe35d410268c761255105db203364ae36e1ffccd6ea",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_22",
      "rationale": "Only the selected comparison respects timing, measures errors and uses comparable tasks. Large wins, net chips and post-result mood do not answer the claim.",
      "policyChecksum": "7285af36ccea5dcef246ede938f22c8ace86bb69ea29a38e876b273db2c032d1",
      "contentChecksum": "32a3b721efdbc149900044a3f81a5971799138502fa345380cbd11c01249c1f3",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-23-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_23",
    "status": "approved",
    "questionFingerprint": "73fb5dd9255a2d8ef9defa3723979da75f42a8b6be24cc837b54f7600a05b0e6",
    "solutionFingerprint": "1e8905937c2dd135991e1f5b54c740961459f996cfc10c6857046d5d865608e5",
    "sourceFingerprint": "ca97a786c0f136e836a3ba0b4a3e0077618d7dcf99c80253b1388f959b497326",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_23",
      "rationale": "The selected statement names a controllable check. The other three make unsupported predictions about recovery, cards or an opponent.",
      "policyChecksum": "b6088e4f73a3f677550e828b9bc17ba4b3f3aa44cdf8cdee90be269b0f423f24",
      "contentChecksum": "e9b6b03967ee675e3f93b71f29ed73323fd5d354774796816446dee78e52ba8c",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-24-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_24",
    "status": "approved",
    "questionFingerprint": "ec50abcafc57cd88231f72a03ba55e51ac927807e743890ea80294a5f603ee1f",
    "solutionFingerprint": "ea1c542ea7f00c16926e7f00f8e7459b7cf385c9d15557354d395c6853ff73f4",
    "sourceFingerprint": "2eb8a9344b2ab08c4c525fb620991bc6d2db005be55d93f2adb5840ad44a368e",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_24",
      "rationale": "Adding ten minutes to 8:54 gives 9:04. Six or nine minutes fall short and twenty minutes is later than the first permissible reassessment.",
      "policyChecksum": "2d686cd16a79b11f3e656d8def15985a7d822423318c7cf17ea77a6fff3c2640",
      "contentChecksum": "ff4d6950c75a32a3a7c1f9ce4e0a9a24d382c935a85205a8c7140237f83a6e3a",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-25-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_25",
    "status": "approved",
    "questionFingerprint": "ae96d2788380a06851b66db2d87281db13f961c0161f8bad00e463c4e608c943",
    "solutionFingerprint": "e597653059ce35e0662723024b20647abb054f852f217d144053d844e560c46b",
    "sourceFingerprint": "f9e14c0d4d4038178b2e9124627c0d6d406fc9ab0bde8d279d0d856bfa4a172b",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_25",
      "rationale": "The first event precedes an omission at decision one. Three or two completed checks exclude a miss in the window, and four decisions exceed it.",
      "policyChecksum": "d8378377ef6e002f2bb2661cccd44e9358bdb9868ddf44bb13065bba036fe80e",
      "contentChecksum": "32015892825b1d3e244b96f3fab15e4eb6a762869b37e6ff2cc1eb81c88204fa",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-26-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_26",
    "status": "approved",
    "questionFingerprint": "21b0409c27e133badd82494d6d93f3607cc4f69e5ba034d28a417d3461182f70",
    "solutionFingerprint": "4796913cf09d39d80b141e61f8f4575e07af2fed78832a313c39619befa60d6f",
    "sourceFingerprint": "7aa6f55a8e2ad90f029dd4e98f29404f8f91f561cd182989ef626878b1832ed2",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_26",
      "rationale": "The explicit mistake concerns total versus increment. Runouts, opponent results and net session performance do not practice that distinction.",
      "policyChecksum": "16f6338f22b803fb54dd3fcf02b9864dedf8349759dd27c9fa415029d98927f9",
      "contentChecksum": "b9fa5ac2284b053d2b6c9014d9ba7da4fa36f2f2b8cf1b811a564d8eac5addf1",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-27-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_27",
    "status": "approved",
    "questionFingerprint": "10e8543c7acc1ee0fcebaa5d122afaf336c738dc11d7d29cb33d57fc508c7a9b",
    "solutionFingerprint": "62c01efb60ef6954b2236abeee60e63d3fdf4651d298896950223e5206e8bd54",
    "sourceFingerprint": "5e5fe0eee6f7fb2e46049c05237236e6b6dabd5831209a79d73d7a8317b554bf",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_27",
      "rationale": "The ratio is 6/12. Neither a doubled error rate nor EV loss nor opponent recognition follows from a timing measurement.",
      "policyChecksum": "6959ad0bd5c5045ce669ec8246b8b62e1aff959dcefa968293f02abfc47aded8",
      "contentChecksum": "ac72750d007c082bda648a8741a94de2567fe9b353ef0f06f9bcd5443d41338b",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-28-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_28",
    "status": "approved",
    "questionFingerprint": "e7310a5262e4a64c2c6e0ab14f8a34f56a8a5dd5b6d7b2031c4ddcb4eaa40ce9",
    "solutionFingerprint": "816092ae5980d9d619892e884588c92f3e861dd907104c73e85c62211771404e",
    "sourceFingerprint": "4d0389d36f78cb64047e5b7da12f9416576c1c56b5f26f6bef0156a3af5cb136",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_28",
      "rationale": "The 7 PM rating precedes the 7:10 comment and is nonzero. Full attribution and inferred intent are unsupported, and a zero baseline contradicts the log.",
      "policyChecksum": "45bf76e6ba210de47fc49b48d1c61ed3c7f22258942c579d77763c5d1114a22d",
      "contentChecksum": "fb9ac1787a1ac8db77dabc5b7264c925b6e29e63a6dbde06658d0f6f2c6acf68",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-29-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_29",
    "status": "approved",
    "questionFingerprint": "0966a59439fb89d9d524767cd7c6f61c4f12e82dfe4bc02e3e367fa6723f6fa0",
    "solutionFingerprint": "f888dadc0479ff4fc75e0391ed40fbe7fc7ba6d82e3117b416d4279ee75642da",
    "sourceFingerprint": "cd898790b30029c2f00c64c782ca0d6fe2cf624c69b60e85b02b60818688a556",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_29",
      "rationale": "The goal is timely use per warning. Session profitability, showdown frequency and departure order measure unrelated outcomes. The explanation avoids division by zero.",
      "policyChecksum": "69a36041286df7a354c982fac71825af8c340d4d238b116ba785d3bf8a409d4d",
      "contentChecksum": "6bf84017dd22bf49b1adee388e93727f08f1dfba1c3dce967d44ada84bb344f3",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-3-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_3",
    "status": "approved",
    "questionFingerprint": "123142341cc352e3b4b99a302f98024505bd0e03f52650886abf6ed87158747e",
    "solutionFingerprint": "b2d4c74803866bd5d4164ff9d290817e034adb752a994b631a271c8f0d81baaf",
    "sourceFingerprint": "7e81464eb67d46195ede4f1767687be987f82345fac763fa2215a07a32863831",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_3",
      "rationale": "Only the selected motive aims to hurt the same opponent. Seat availability, stack depth and scheduling are unrelated reasons to move tables.",
      "policyChecksum": "ef1f1a2185028271b90f0d10e218d02c3c42cae06e4451b6f2f4371ba66ce919",
      "contentChecksum": "6a05238cbb180f1da717a208948fc27c07cb4a0cdf37e6c593354580b7ebccee",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-4-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_4",
    "status": "approved",
    "questionFingerprint": "4a101bc5ba8b4036e0cc2b9ca6b1cd5954199e6bc762da8b3814a1e7bc2aee5a",
    "solutionFingerprint": "a21a93d3000e615f9966426fbae14ca4286083edaf99208ecaffb61a47760483",
    "sourceFingerprint": "374343725b2fe183baca0fd9516414b816dcb8411edc2d5dad229f52e793e203",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_4",
      "rationale": "Reaching the stipulated threshold determines the planned stop. The rule says nothing about emotional response, causes of losses or time to recovery.",
      "policyChecksum": "a5faadc4df3929d5dc17041847391dd8621f3390b8a170af5086e4411b8a247c",
      "contentChecksum": "ebe201adb85f0890438e65017a4b4569242d5839cf9d8362a576c972335c9dc4",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-5-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_5",
    "status": "approved",
    "questionFingerprint": "6153a3a4fbffbc620e6a3c31defbebb8ae3cc5635a9b32e0cad22e615b6f7248",
    "solutionFingerprint": "add88a214cd876742996984ced539348dd38bb3570b0149c05ddfb9d8a441d73",
    "sourceFingerprint": "ea387f491f489fa5320c16e913be52263f3e67b549cbe43207f377d4837befdf",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_5",
      "rationale": "The replay checks the specified capability. Past results, elapsed time and player presence do not test recall. No general psychological inference is required.",
      "policyChecksum": "dc92e59903a145a2c622d33899c4d8de099ce9a31c557a96e431971b9a35b04d",
      "contentChecksum": "8482b64f44b0f76d3713aac6328d6d0d689878a91ebfdcc60e612973a3653fc8",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-6-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_6",
    "status": "approved",
    "questionFingerprint": "23bffd595031e604a6a1e897238183e3e52868ca416970c0b1675b60b37e5c02",
    "solutionFingerprint": "3b4221cf1c41bbf89b326c03cdda7e70e70b39432f2912db169471b9f4ea5296",
    "sourceFingerprint": "10cc0be07e9e45e918bf15fe63b9bca3430c88f4ffe8312b48c1e8f860f28d39",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_6",
      "rationale": "The observed change is opening outside the planned range and the recorded motive is recovery. A tighter table, different sizing and fewer hands conflict with or exceed the evidence.",
      "policyChecksum": "54ef5372ee03ea9860a386538bb1b8d6c4f85d9fa848daaddcb8641bf0bba269",
      "contentChecksum": "50e8384470b8f2dc64af254ab46046038b37b095a196163f5a1d6c4290871d04",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-7-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_7",
    "status": "approved",
    "questionFingerprint": "7dd814f703ba7fab2aaefbbb83f6895034447f49c1a2052e0c2af3b71f37314c",
    "solutionFingerprint": "b27e7f8c457f461f60cff9c16d2a046acb5633fec52be33efc941a93658ca1cf",
    "sourceFingerprint": "3850cdd5701fb7119d8d3a8366dd12234c234d29dffc766313f0441166306ec7",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_7",
      "rationale": "Logging the pause per eligible decision directly measures adherence. Outcome, pot size and later mood do not identify whether the pause occurred.",
      "policyChecksum": "d1101d082832c7656c340dfbbeb009499cc6f92e7087521d56cc1429bde99702",
      "contentChecksum": "2e90e61aa87b9f181cecc9de6e17a6c6111b2e44f3b897fe3d0d164464191580",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-8-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_8",
    "status": "approved",
    "questionFingerprint": "ddebc117f4dfcdda308ae2a078624cb1f6461a50fb544cd9eee26c29f384b55a",
    "solutionFingerprint": "3d4968c34f1bd70d87be109b5030d5c320f20f0f15509201d79bd8cd5300e131",
    "sourceFingerprint": "c5f2f0c39fd1bc875e9ccf8256e70e74f5c0492d49c340720088e09189786cb6",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_8",
      "rationale": "The selected thought asserts an earned right to the pot. Wanting notes, expressing frustration and arranging practice do not claim an entitlement.",
      "policyChecksum": "dcec336d486ad62ce667ed2c60ece1b903ecc2a387c8fc213adec79fbd03dba6",
      "contentChecksum": "3f811afb5cbebe62c34cd1ebecb7270c8dec412f7280d3653cc343a8c74b9e08",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-tilt-control-9-v1",
    "gameId": "psy-001",
    "questionId": "psych_psy-001_9",
    "status": "approved",
    "questionFingerprint": "4a2c534f7b78406d28e1fba4946c9ded4337f9007da979a231041bff7d759441",
    "solutionFingerprint": "5423d48514a2fdd570ba4a7327f43e7ace77e8d48335b0a9b2ddaec0d070d675",
    "sourceFingerprint": "750824780cf4c0e295eadcb1811c357920c2f02273a9f43c922263a7822887e1",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT authored-content review agent"
    },
    "reviewedAt": "2026-12-13T11:07:50.323Z",
    "evidence": {
      "kind": "authored_concept",
      "reference": "docs/training/reviews/2026-12-13-tilt-control.json#psych_psy-001_9",
      "rationale": "Skipping a check is observable conduct in the decision process. The three alternatives name feelings without describing a changed action.",
      "policyChecksum": "c14f2c52c784565d63c1bb5fb50a99deb6fd890be43c7d74622101d068f56066",
      "contentChecksum": "8322712e3b18d65f6334a4315b74b2b7ae4d3ddcbf4d858d789026d7b912946b",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-0-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_0_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "0649be84edb4ebea8f2b3a5dd9fd59ab3bba3e0e77bf3d4ec7f38ff72d4936bd",
    "solutionFingerprint": "de345ef7909d9350a008bddb9afdbe6ccee8b486e6375d4fec5fa67abe9e9fac",
    "sourceFingerprint": "5f735871b2845c12676d77e65bcd7c3a33f7c36464f5581978f8c371d84257c4",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_0_combo_math_v3",
      "rationale": "Kh and Kd leave only one king pair. Of six AK combinations only clubs match. Enumerating 1081 possible holdings leaves 10 matches. Only B gives this count.",
      "policyChecksum": "9d3776d7c0c995e42db7b53c24c0c102a5e7a395461b5e3622cf3f23fd098b06",
      "contentChecksum": "e29557dfb59ed1fe7c4bd457c7253920aa41c8d9c7b2f25a8e05cbbd89ab7f68",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-1-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_1_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "2884ac2c8139f6ce946a2998f4fca3f27cf4e6377261406cca872815a493810f",
    "solutionFingerprint": "80e4e300802b16057e2870b6d06231a9c8ada42b7228cb53b3cefd2a0dfafc14",
    "sourceFingerprint": "5cd348b5a4d812644b4628e0059b3fee5e91fc7476d1e73ed9afeb2fbaa4a432",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_1_combo_math_v3",
      "rationale": "The two visible aces leave a single pair. Both surviving aces can make suited AK. Enumerating 1035 possible holdings leaves 9 matches. Only B gives this count.",
      "policyChecksum": "26e779c860a9b87ebea60f0b5469307bfa5f8c77c62d59af07c30741474075b5",
      "contentChecksum": "5579e6945b70fcad47b6721f309b240e64c03f882517c226ff9bab6315d97a4c",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-2-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_2_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "f8527c5a82b9c553bbda2a5ea4dc6f566a015a382b9dd7f9027d9d2727d5a15b",
    "solutionFingerprint": "63a74855d2c360dd322c67a99a292ce8d557c65da785b1de2f5f6711d015820e",
    "sourceFingerprint": "1701cc6103b465d1fce7c7c144108ad4332f92170321e8d526ede20c46b4400c",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_2_combo_math_v3",
      "rationale": "Two queens leave one QQ. Jh removes the heart JTs while three suits remain. Enumerating 990 possible holdings leaves 10 matches. Only D gives this count.",
      "policyChecksum": "44bccf36a826677c63faaf0272f9fdb7c9ab1a39aac90d40965ca8c9308e11fa",
      "contentChecksum": "5303252b71d8b557250f9e252e0629847ecdc70799952972b3c310fdee1010d2",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-3-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_3_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "fcf6d43afe0fd9bc1d8766c596a77725b82adee00045df88fbc3bd7fd52ea56c",
    "solutionFingerprint": "aebd369f7dc0394b67c512575ac23563d39615b75af6ce2eb7ccab08a98aaea6",
    "sourceFingerprint": "a037a207842ac74700ad3bca835c34f208efeff2464bd88ccb46b2ad1c4bd667",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_3_combo_math_v3",
      "rationale": "Only hearts can still make JTs. Five of the six remaining JT combinations are offsuit. Enumerating 1081 possible holdings leaves 13 matches. Only B gives this count.",
      "policyChecksum": "c3f64bc2c5a2ed5417e95ec89b6cd8d7e90a440321a090be637dac0f46eb5320",
      "contentChecksum": "0b125c0a64812414d9d8ccc467e124e6d0956d52c1452747b9b6d910937770c8",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-4-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_4_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "1e33f6cf34af85ad15fabfa2d2f703e8b9acb0f82d421d8e88442fdc7757c809",
    "solutionFingerprint": "99f176701017c1befd7fc8deb4851de76253bd005c148e5036f97b558e2f3a86",
    "sourceFingerprint": "2f48f5822edb836a051253c7fe42fb0bbd97f8916b43464e115df07dcde1015b",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_4_combo_math_v3",
      "rationale": "Ad and Qd remove the same suit. Nine AQ combinations less three suited gives six offsuit. Enumerating 1035 possible holdings leaves 18 matches. Only D gives this count.",
      "policyChecksum": "864e23b1bf937a815e083c6e3227ddb65beca25483ddc14ec88570ffcab82294",
      "contentChecksum": "405b3200555c13579810124543f42db1d4b98f31e965bf76e6b136bd9d9f2f54",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-5-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_5_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "6e1c6618194e79ae544ff9301d8b349969ae97a28a96ea5b7463c33c84457df5",
    "solutionFingerprint": "f503e379a6a68159e53f783571f2992a0f95f4339c7571ee5e0d171e64806568",
    "sourceFingerprint": "004770c6a84142c94b5ff546908acef31d2f37b0f221674e64ea9dcee2f551f0",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_5_combo_math_v3",
      "rationale": "The exposed eights do not block either suited connector. Three pair classes each contribute three. Enumerating 990 possible holdings leaves 17 matches. Only B gives this count.",
      "policyChecksum": "28c9305155814896974a5f1969ef04454c39ef9406a009a9c78a824af24d6ed7",
      "contentChecksum": "bad924c447fa16f681870af15f449288ef8cb83d3829c7cf098eef26d254ba70",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-6-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_6_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "be801918f130b5f476e623e1f2e615084c87bb7bdb02403b1afe2df128ef0b60",
    "solutionFingerprint": "93f22c2da5aa8b32d1c50450700c56f23aad9b2ced48a4cd7f3b6a3f9a04733e",
    "sourceFingerprint": "0b331b3a08ba1d89437bbba7209ea7e371b3e5b6917f8db93b8d97d6b89f022b",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_6_combo_math_v3",
      "rationale": "With clubs, hearts and spades each blocking QJs, only diamonds survive for QJs. Enumerating 1081 possible holdings leaves 10 matches. Only C gives this count.",
      "policyChecksum": "4982ae7e0ec0f1a413a32937d29b41fb2f37b1e736677d0adff7c2bb6c568b2d",
      "contentChecksum": "8eebeb4c59025886e93aebedfc9abd01bd1c1989a268304589155afabd347644",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-7-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_7_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "9ca5ea498b8417e9a0d9b393feeb83436d716ef0d0931b2c747c04cc96e4ea82",
    "solutionFingerprint": "26de0e3aa561aae665f079e255848a014b1e29de8220ddca5a5ed75c39f6bdcf",
    "sourceFingerprint": "8fc25063e1f9cc9709bb734bbd1f42dae45887c0758e7d3e32fa00615308c334",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_7_combo_math_v3",
      "rationale": "The heart blockers overlap for A9s. Hearts and clubs separately block K9s. Enumerating 1035 possible holdings leaves 14 matches. Only A gives this count.",
      "policyChecksum": "738df462b953ebe782e378a840366bde575b8de97a99190e86ee816012c8ff37",
      "contentChecksum": "2e41364a6db0304746c39e228c34d11528cadd19e153078f413f53c8403828b3",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-8-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_8_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "d739f49b696ae60387eb812d4d38cbcf967abffd962e2bb33630f6694a2f28db",
    "solutionFingerprint": "2ac139591f96e9ba6e2f13c8644ed73680f3529539be3ab0a45d7dfb1a7b6ecd",
    "sourceFingerprint": "b50b0379ded9dd22e79f8511ac73d6ade55fd747b51e95c4efb85da16f6ca717",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_8_combo_math_v3",
      "rationale": "The two eights leave one pair. Clubs block T7s and spades block 97s. Enumerating 1081 possible holdings leaves 13 matches. Only A gives this count.",
      "policyChecksum": "605ef2baaccaab6a73e66cb951ccdd9bcab054a5219bd73cf5c09d212e6bb3ea",
      "contentChecksum": "a7d84f9a309702127335c7ca12437f9aef4ff391c3beac3279c3397fe8f1d476",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-9-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_9_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "a3b61f3db7d4052187d864f6970356e2a96a74bb72dcaf3e1e791d8f3d048afc",
    "solutionFingerprint": "2ae89b85535f3c8ce70dfeb2208a43c60af1c19ac3c05a4cccb536593387bda6",
    "sourceFingerprint": "9ff27ccc5bbfe4ab1c6a9155ef57eaf280aa8071675e8eab4e1317f7c3f9359b",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_9_combo_math_v3",
      "rationale": "Two aces and two jacks remain. Spades supply the sole suited AJ of four combinations. Enumerating 1035 possible holdings leaves 9 matches. Only A gives this count.",
      "policyChecksum": "d6a38245d54075509bf70a37e40bcb5cf698fd52849e2daab84b9401450f74ea",
      "contentChecksum": "c9409e49fd286ee066de857f704ee71d578110ccba4451d503d6cbbe7f1ded2a",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-10-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_10_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "35874c982662eb006acb10252920647a1a01d4f99baf02c67c34ffe7b274de6b",
    "solutionFingerprint": "a24e7d6aef9388fa3221e15b6bc2193325c8e30794baaded71d5ef93515de4b1",
    "sourceFingerprint": "8b209d7f57f06ff640057194a441f3d4d484748d7ea9dd779c9c2370732d75d0",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_10_combo_math_v3",
      "rationale": "Only clubs survive for AKs. Spades and hearts block AQs, leaving two suits. Enumerating 1081 possible holdings leaves 7 matches. Only B gives this count.",
      "policyChecksum": "cbbdd8ddfb265b315b18558d58aded6fb9e2bdfe081c0fbcfbaee1a0377b6262",
      "contentChecksum": "6a8b38b0b72a53d7a5dcfba655e6edc90f56aa3c9897df54426bd6cb9b91cf96",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-11-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_11_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "dc8a7a5daeeb4e737d0b2b31811978b49c72399965c20688f7275ef0dc388f56",
    "solutionFingerprint": "59ea38dfdf574e4134127cb1ae5de996c664376bc04836a923f8959ba8f41077",
    "sourceFingerprint": "60930ed9c3898abfcdee48fe458cc3423e9bcf9132f76354a0ddea5e735c82e5",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_11_combo_math_v3",
      "rationale": "Only hearts and diamonds survive for each ace-high suited class. KK contributes three. Enumerating 1035 possible holdings leaves 8 matches. Only B gives this count.",
      "policyChecksum": "eee62f966517b7eba9b881ee01d6d8bf7c3cb9cb400bbec8d7d7d1b478b1c7b6",
      "contentChecksum": "e041dcdab3172b8c69893d77578ca4ed1e8278056acf49abaf0a7cb0219effcb",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-12-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_12_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "1addb5d2d367b84f1e7a4a31a18f3cca0e92d1d86f15254153aeae7e2397c732",
    "solutionFingerprint": "820abc71c34b2dbb09ac336611abbe484c5bd6c5b8c305cab80fe054a9971238",
    "sourceFingerprint": "b39f2def70b0f224484fec5e8039a79cc377147495af4a3764bffa6be29d0450",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_12_combo_math_v3",
      "rationale": "Ks takes one AKs away. Two different queens block two AQs while all six AA remain. Enumerating 990 possible holdings leaves 14 matches. Only C gives this count.",
      "policyChecksum": "954571f5217265c05913904e12acf2d0586e27a07490469e79a9fb668af680df",
      "contentChecksum": "4158e8f23b0c1fdba3e70acc770c91343a582357d7cde926ab834b66605da988",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-13-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_13_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "83ea52a344f4d89d6534bfc9f949298bb7a5635e7a5093e92fa9ae59ae66edbc",
    "solutionFingerprint": "1b6a3e9698cfce70d30a49a9938404f0f73be6ca08d1c88f07433a1fa2105520",
    "sourceFingerprint": "86ff743839c0c8ac000f4634fe08f8dfd9a4f67c2d4c1c1021ed912fa54c9984",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_13_combo_math_v3",
      "rationale": "No ace, king or queen is exposed. Both pairs and both suited classes retain full counts. Enumerating 1081 possible holdings leaves 20 matches. Only C gives this count.",
      "policyChecksum": "d118a55e6975c721ea6d4500ce3e15890fc2e3d64066d107e49f5061f145cfa5",
      "contentChecksum": "43b90c0785e0b618290a7d796f222d224fc225498f9fb38ca939da0e33d78de0",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-14-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_14_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "0c35f5cb7eb5eadd249c2566ecda269536218e36cf97e220ac185b40a23c5a73",
    "solutionFingerprint": "4ac23239c8a804f169d38618d7e64af763659bc0238f35b3d2c5ce21187bcc2a",
    "sourceFingerprint": "b2006720712bc052071b25bdeb0e1a67359138cb19504c3aa8190eb979dd5ceb",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_14_combo_math_v3",
      "rationale": "Every relevant blocker is a diamond. Both pair classes and both suited classes retain three each. Enumerating 1035 possible holdings leaves 12 matches. Only A gives this count.",
      "policyChecksum": "8d68799d6ab501959329c26324ac80626ae67647dfdf8efdc984650d728288cc",
      "contentChecksum": "2b252284c937a14ae64c6eb6d03512c1e83b9d5d36f6116e6c31af3d716e3303",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-15-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_15_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "3ad7d479b55ded020f27fe384f069604d554b0b8b4aab7a778bb2141d1b05fc3",
    "solutionFingerprint": "1a535ac088c5e41d989d994386ae255cb4ea71d6d72aaf9c06870a58110b7f1d",
    "sourceFingerprint": "a090f7fc9628dd21b4e95ca04ae4930d93ec0d00270ec94c17698497d45463a6",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_15_combo_math_v3",
      "rationale": "As is the only blocker to these classes. KK remains intact and all others contribute three. Enumerating 990 possible holdings leaves 15 matches. Only D gives this count.",
      "policyChecksum": "2ebc250d06783b2c82324a240aa33c1bb0650a58ca2551b5fa0af7faa6b5f6dc",
      "contentChecksum": "65b044ed9cf7cb45c02a41ca18bd1079f1ddf4d170dbe694661fe846486db461",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-16-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_16_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "1c636fd31c85c954ebb87a94bfbb8e84dea76e36753f6083c00a5e6d6dcd4853",
    "solutionFingerprint": "cb6a6a45b601389018641bd9fc9e3ade345e51e883e7ccd12cbc6758021fde77",
    "sourceFingerprint": "0dc14ec6b9df6aabd512adc7638c5cd8eb7cee8e76138b77bc5e33c0db26e374",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_16_combo_math_v3",
      "rationale": "Ks and Qc block different classes. AA is intact and both suited classes have three combinations. Enumerating 1081 possible holdings leaves 15 matches. Only A gives this count.",
      "policyChecksum": "5806cc3065bfbb67bd233083819304e8ea6e4b1aeb857088e04d287bb5ba7247",
      "contentChecksum": "96435160269573de5e6d925558e2171b9e6cf9ac951ff3790ad3f2802680171b",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-17-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_17_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "75cdd62317bc78a36e3d06c90b717bdc101a0af3100d4e95311e4ecbe032b9c0",
    "solutionFingerprint": "412851e5d3d8e7906d1da6eb5f0a20a0ba1cac5b014f9669ffe8aab8bb1dace1",
    "sourceFingerprint": "6e96357c3209f3bfd15de821cf7893a8fb9128f86b32703335999f28b38ad30c",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_17_combo_math_v3",
      "rationale": "Ah and Kc leave only diamonds and spades for AKs. AQs also keeps clubs. Enumerating 1035 possible holdings leaves 11 matches. Only A gives this count.",
      "policyChecksum": "d7482146b247321df2345277259d9289541d274beff3490a2c27b5e80a1e16a3",
      "contentChecksum": "96dacab3eadfc62a31091ba0e59423ee9d211b21f9f4678bd0b6fe23d8a7fedd",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-18-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_18_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "36ccbeecc443b66293f799c6f76356bf2f72418b7084ce1900a814c76353fa2e",
    "solutionFingerprint": "97d8f96430d063c650831d99d51fa687268ee28e1af0fc98040bbb3e05ba9551",
    "sourceFingerprint": "df768137708582627b65a8d2d0e9f29322e70a10af2d84c1532dde9dd60213a5",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_18_combo_math_v3",
      "rationale": "No target rank is dealt. Six combinations per pocket pair and four per suited class remain. Enumerating 1081 possible holdings leaves 20 matches. Only C gives this count.",
      "policyChecksum": "d34f46b7fcb319bb4ad3d905ad5317c52c503f52081ac37f7f27cfadb81901d3",
      "contentChecksum": "01effb7811c3c34e14558a08f44477c639761d9cfccc66a9d45d1a9b0d5d0fa0",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-19-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_19_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "4665ae6852b6993a11595625e5373a4087c5e27750c04ecf2b78901983ebbb78",
    "solutionFingerprint": "80b9d4af1704f74305a13aa9581548109f4079f4926c1fe3bea53dfe9bcc1036",
    "sourceFingerprint": "d9fb2ac569bebfdd6e4f86da17d4217ff910a1ea4fabdde1052406c0432a54d9",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_19_combo_math_v3",
      "rationale": "Clubs and diamonds remove two aces. The remaining two aces form one pair and two of each suited class. Enumerating 1035 possible holdings leaves 11 matches. Only C gives this count.",
      "policyChecksum": "b96d00abedefa684a76f4cd257f39e2f6cfe3650e242929e9024bde7c6eeec85",
      "contentChecksum": "557e318d67290b3000270e02870dc0d65dba1089a1879029a1a7b8c38cbc14b0",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-20-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_20_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "4f128ad985fa13eda8df9926b6e92be98c0a09a012d84f06cf1157cbe15fc854",
    "solutionFingerprint": "8d3fe393ae2a9878ef151f39a42b2523c91ec6df69cceea11172449757fa39ee",
    "sourceFingerprint": "20f363feb348341121266c1722f3a7704952397d6e8c4ae032dbf9ff464247db",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_20_combo_math_v3",
      "rationale": "Three aces times three queens give nine AQ. Only clubs and diamonds match, leaving seven offsuit. Enumerating 1081 possible holdings leaves 18 matches. Only B gives this count.",
      "policyChecksum": "66ea7117fdf03faa135814910774ea8dac0049ce649188a24586208b73f39f4c",
      "contentChecksum": "dc2a39f706400566d4119f691452faf789663dce128a9b8bc005d2611561233a",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-21-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_21_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "17c0971f0bae3bbeefc851822b3fb370b80db9bd38a1a1fc63a64d6fb0bb5553",
    "solutionFingerprint": "c554e75311918ab0e5c5e54e3cb7dd58e1de66bb36db43afcc9461f7827542e5",
    "sourceFingerprint": "8353c93fc2719ea32e7ba11499ec44848be08b461481bdf1f030857bfdcfd624",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_21_combo_math_v3",
      "rationale": "Two remaining aces each have three offsuit queens. Kc removes just the club KQs. Enumerating 1035 possible holdings leaves 18 matches. Only A gives this count.",
      "policyChecksum": "d2448ca0dce527e99d73b9850ebfc31142a53e18bcae43cd91c3f4e78bc98118",
      "contentChecksum": "eb6e1460e8a756a80756fb0849fc5664d93261044022be5a1f1501da2db4f756",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-22-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_22_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "a503e278b00487a789655bb1ab0c240873b4b4b3851863283580026a624ab2d3",
    "solutionFingerprint": "2513c851ccdcfe628ae1e2cf5aff4f3904a6ae1c0f9cc126e8179237f1d5caff",
    "sourceFingerprint": "7e20c62f0f7e8fa8234b84a5626a8a10b158623f914a633d2696051cea3d8c09",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_22_combo_math_v3",
      "rationale": "Only clubs remain for KQs. Two queens leave one pair and six offsuit AQ combinations. Enumerating 990 possible holdings leaves 11 matches. Only C gives this count.",
      "policyChecksum": "bf8987b46fd9ccaf1e0fc8595f6fb8beb51c182c61397a05933273a2ffe10d71",
      "contentChecksum": "095d66a110a90bc8ccd82f123d54c7fa022dfbab2e1d9bfb9e5fda114d1dd4aa",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-23-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_23_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "739021d386123f373c036d36125bd4f33454c4870e0600abc7c36458ed50f97f",
    "solutionFingerprint": "015a854bbd29bc9469932c768a771c1d2161b654d6bfdd5ced0cec9751d64be2",
    "sourceFingerprint": "95ace429a4e1cbdd3f277cab0efde118f6241563c7210ba4a99587417eeb244d",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_23_combo_math_v3",
      "rationale": "Jc alone blocks the target classes. JJ drops to three while AQo retains twelve. Enumerating 1081 possible holdings leaves 25 matches. Only D gives this count.",
      "policyChecksum": "ed92c7fcad30e14a5194bffd6231dcee369a3def6b2a2decf9428ddd01c9014b",
      "contentChecksum": "ce90a7e89c2f39bd7df40b8c5986c79257414a839b38f0b2542ce1d7f7ae9c4b",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-24-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_24_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "1ff570869c4142d9ff9cc657affe0fe44e716aae20b208f64cc6023c056d6feb",
    "solutionFingerprint": "6f764efb168a94d177792f20acb3c77a27ced4af15c3827d0feeffe211f6b53a",
    "sourceFingerprint": "6e03a008008aa2d33a75e6e2984384c197b670b05b04cf2d111302e1a820778e",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_24_combo_math_v3",
      "rationale": "The same diamond suit is blocked on both AQ ranks. Three matching suits leave six offsuit. Enumerating 1035 possible holdings leaves 18 matches. Only D gives this count.",
      "policyChecksum": "1f0381a742161489962e2ad9e790e5465d17509c182c664458e0c1cf26c65a71",
      "contentChecksum": "2590d93efa1860175f4c4b6c0abbe97d34704b6025817a1c459dbd2deae7d21f",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-25-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_25_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "717165d55b84db519acadbb45db812615b7055d6a5e7073e561002a69ea98a67",
    "solutionFingerprint": "81a8ee1cff8258fea698b7d4a6b6eea19a0ead272f7593d3d3a2f1ea355fe668",
    "sourceFingerprint": "9392425f358d8f6e62cf6b42438edd08dc87b69f580cae375c89e8fe52c3cb1a",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_25_combo_math_v3",
      "rationale": "As reduces AQo by three. Neither target pair nor the suited king-queen class is blocked. Enumerating 990 possible holdings leaves 25 matches. Only D gives this count.",
      "policyChecksum": "fbbaa69ee7104a6eb89bd502267dfc38ceeb9562093410734902354d3a8fed6a",
      "contentChecksum": "63393a6eedd56c24f49a3445ed5f0a118c9000659e87b28d889eae76f8afabea",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-26-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_26_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "51164c8f364b0269bc98444904e622a604cab99a3baae43d7d3757cd57ed99db",
    "solutionFingerprint": "6f1dc9981b354acdcafc8b5cac16067573d266ebaf7f140eb0567ecd82c8f73a",
    "sourceFingerprint": "39b25ec27f586071dc7793c4630104b86e6ce1ccf208bcab9d9e60a329c8f721",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_26_combo_math_v3",
      "rationale": "Only two jacks remain for JJ. Ks and Qc leave hearts and diamonds for KQs. Enumerating 1081 possible holdings leaves 15 matches. Only A gives this count.",
      "policyChecksum": "aad78774e4ab6f1379ade003c5458f7da4c44f82d80add7eb8153f7a122046cc",
      "contentChecksum": "5b8fccc599fd1b586bb6bf55bcc6b4b8bd5fb0fdf3704ae5c36019ef539a1129",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-27-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_27_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "a4456b64a48208e067641a91fe818345389c2185b2e02322e55116ba9d4e156f",
    "solutionFingerprint": "a0d2b2f342d8c7a149aead2d93e23e94981c5402a4441822d745c4a083e15523",
    "sourceFingerprint": "c0ea24e05041828973fe667004c85e879e80433a2a9b66c6255088dba8bec6ae",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_27_combo_math_v3",
      "rationale": "Ah removes three AQo combinations. Kc removes one KQs. Both pairs are intact. Enumerating 1035 possible holdings leaves 24 matches. Only C gives this count.",
      "policyChecksum": "ca21133ced239ff089cd943a0f1bf1874a0e8444f6d4f179f366f07feb9ae6af",
      "contentChecksum": "65cafb5d0664a08c2a7fcd8233749e2b9d1282a8a8fef0abdf77aa0b51e5c890",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-28-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_28_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "c1e85e82dcc429aa22a3985e24072cbd1aea1f7fa192e6cf1537dce97f682ab3",
    "solutionFingerprint": "303ecef50a093368434dd98ff5c25ed2019183172ddf26c3ed7bc463066b8690",
    "sourceFingerprint": "518e52ef46a7f6aa45bd4b434b82a5d2959b9857952bfb28b300be86a38c7c22",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_28_combo_math_v3",
      "rationale": "No relevant blockers are present. Both pairs, all twelve offsuit AQ and all four KQs remain. Enumerating 1081 possible holdings leaves 28 matches. Only C gives this count.",
      "policyChecksum": "362eda309da266d6ce6ea4ad52a8ae95b64a87ca317064b41d7207bc976b7566",
      "contentChecksum": "d9b8ec702a64dfcce3a4516bcd94a4003490a5e6e57bb778feb0b78b18080668",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-29-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_29_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "70ec66c7ef59677f1e01dd2eeffeb97c247716e26eb1f3e27001aeb35ed861ea",
    "solutionFingerprint": "947b8aac81aca71b21aa6c24e8cf73bd7e2b8f1a6dfd7089ca45445070f974ae",
    "sourceFingerprint": "1af2c13f13e51dfd336ab9f60ab046a299a962760702facba88f4e77ccf6d53f",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_29_combo_math_v3",
      "rationale": "Two exposed jacks leave one pair and the two remaining aces each allow three offsuit queens. Enumerating 1035 possible holdings leaves 17 matches. Only C gives this count.",
      "policyChecksum": "1f1c115b48d1a95b92f8d5efc6c1c870e678802c153bc59de3d4e02fbb1f11fb",
      "contentChecksum": "fb8da049c5281c01ab78191518753b85b98b527888d5dd32fdabc60bc4897969",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-30-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_30_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "4458263116566ee35788d6dfad847a0f6c280397a0c984cf4f8dbd8fb3daf05b",
    "solutionFingerprint": "402ab05a350291afe2e3882c2ec6a34bd98fb9b8edf1b242e017c899318b2a9b",
    "sourceFingerprint": "d63d867aeee52ad406c444984215167e74d56202b4134d935315d08d878721f6",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_30_combo_math_v3",
      "rationale": "No ten, nine or jack is exposed. Both pairs and both suited classes retain every combination. Enumerating 1081 possible holdings leaves 20 matches. Only D gives this count.",
      "policyChecksum": "aef964f50eddc687224c723a34809f6f2d837c99a16ae0faa9037af623807b43",
      "contentChecksum": "6faa874f95cfba5f28be4b3457d673da9c09f3ff4998591135645694807b7f80",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-31-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_31_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "e7aa861cc985c0181bf9ccb126912d063523d1aca60aa69b7008bb28ed347b8b",
    "solutionFingerprint": "4b06adaab29c702949c53bd06474824c366327bf19ea0725f029fd5094ed76d4",
    "sourceFingerprint": "042eea6432c2a3add69ac85f31874ba6c28988864e1e414b19b701ce1b0c1529",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_31_combo_math_v3",
      "rationale": "Jd removes one suited JT. The nine and ten ranks are completely available. Enumerating 1035 possible holdings leaves 19 matches. Only C gives this count.",
      "policyChecksum": "c46fead4945e1b57a77e02139c7bdb494eefd39c9e943406ee56570b5c0fd85e",
      "contentChecksum": "711164cf14e32c6f067b36e84eda4efc36c0da78f7a18a0a291d80524a10b096",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-32-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_32_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "8e12f1cc7c088739198bc39a433802e0044020ddd93025b475a7536b3bae3c30",
    "solutionFingerprint": "d1f2a8607698c54d367e2b0c8d5a1fcf58bfc1cf2dd38c2e2333a57d079e7160",
    "sourceFingerprint": "2c6c1e61e6420691b799794c71783c48d6ef3c9caab5f61184dd74ce17a18c6f",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_32_combo_math_v3",
      "rationale": "Jh blocks one suited JT and 9s blocks one suited T9. Three nines remain for three pairs. Enumerating 990 possible holdings leaves 15 matches. Only D gives this count.",
      "policyChecksum": "3d6d78d1d7041d39c650e36d5ad528490395ec4836d0950f1859dd359c87c823",
      "contentChecksum": "66d693f644b6904e9b62aa4c71f105ee4fd84a1c1c166722579287f7f53996ef",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-33-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_33_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "574a48362b185edfeafd404fc81af3d1ea6d9b14cebb407ffc47ac8b73a482bb",
    "solutionFingerprint": "fb0cc2c17081ee35f7bfb0623e504e45eb8fdee0fdf1345a4957c201ad924541",
    "sourceFingerprint": "223461539395e38afb2938601d7ef5ca0893764f68f8d4c018c1f7c3e5c9c310",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_33_combo_math_v3",
      "rationale": "The only JTs is hearts. T9s survives in clubs and hearts because spade blockers overlap. Enumerating 1081 possible holdings leaves 7 matches. Only A gives this count.",
      "policyChecksum": "cce17bfaf991fceb4af4fcf190d24692ef53bbe2f7639c135700fb6780ef825c",
      "contentChecksum": "d773af083538789b16aedfca6be8eb65cacf3239b1c0d1c94ecf4fac9b7e6497",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-34-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_34_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "57619c8f7725cb6128eebe8601c0a6390eb37e2d53510475843c7f7647482a30",
    "solutionFingerprint": "7383296c25c2574b14237a22824a328e6fae8253815eb3595811149807b0b68a",
    "sourceFingerprint": "57319cd254ec53dd0c5eca3ac9dd8ef75ae8b587644afe825720023e6e54c6e7",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_34_combo_math_v3",
      "rationale": "Td removes three TT pairs and one from each suited class. All six 99 survive. Enumerating 1035 possible holdings leaves 15 matches. Only C gives this count.",
      "policyChecksum": "8f9f15c64502916813f9ad9603a447ea62136da175259e18f0d7b043f2295c15",
      "contentChecksum": "de0b48e1abfcdb65a1371bca015e0feb1e35ee41f5016a4a0fa3c7d146eb233f",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-35-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_35_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "511c14d1e92886ead13f19a566dd759ff997cc165e254eeadf516b2b80a6ac61",
    "solutionFingerprint": "477fd3efe67d722020bed6c1a79309e9e9e275dcec6ba4792216e2d6c59d8036",
    "sourceFingerprint": "a4229e3b6c102bae9e58f8fa277d20fd9f688b7607371ff997cf12f6a2df2e75",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_35_combo_math_v3",
      "rationale": "None of the seven exposed cards removes a jack, ten or nine. Both suited classes retain four. Enumerating 990 possible holdings leaves 20 matches. Only B gives this count.",
      "policyChecksum": "68050cca09add8cc670ff26e113cf32571c1bd955476136bccc6f822c358e517",
      "contentChecksum": "738acdf9e7858d3ab8e3b8b35b1b82105048c2253aa7de0885ecd28c608376fe",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-36-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_36_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "c059d58d7a9c40bf5633c6d3dd6a4c2a07682cb3f18066d9028005fdecfc4025",
    "solutionFingerprint": "85cbb9ffa3d0403a721ca330a709533f60901ffdfcc5b5f3f09c6c4377bd8ec4",
    "sourceFingerprint": "a4c98910f36c6bd9c97fb80f32edf5f0c98a52fc3fe446eb635615e4a9891faa",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_36_combo_math_v3",
      "rationale": "Js and Jh leave clubs and diamonds for JTs. Neither pair nor T9s loses a combination. Enumerating 1081 possible holdings leaves 18 matches. Only C gives this count.",
      "policyChecksum": "ecc23cf0e6165cf613a22e6686ca384c75b0b7899f7f1376cd40783073a41477",
      "contentChecksum": "d853fa8ca6c925a3b86098db3b3973ee27835267dc031c8d0b28b652dda819e2",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-37-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_37_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "7d66b3bff1c32a39c57c38e3da9addbc7ff0c3c65aeb00ecc67415d34a06eee0",
    "solutionFingerprint": "111967b48d03706680b3309de2f56f9c8ee0d5e569e29966b9d72a6003d8f317",
    "sourceFingerprint": "02d575023fbde9cb7662e05232c11156715fd79d77a204e8068412d6173f27df",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_37_combo_math_v3",
      "rationale": "The lone 9h cuts 99 to three combinations and T9s to three without blocking JTs. Enumerating 1035 possible holdings leaves 16 matches. Only A gives this count.",
      "policyChecksum": "6b7257619e103904a5179e57870b83e422a737eb231352e61f26f71486b2b54c",
      "contentChecksum": "18ff834f27610f84d4c023d7f4675e6c2a2c58ebcd176f02c1d1a8053e5609ef",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-38-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_38_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "5c95394985f8c49fff3c195da412e9946e3a3e2cc7ee729933d899bb2d5aa496",
    "solutionFingerprint": "d4c0a9c5812cba7f3e5dcd73a754d3b779d8c99adcb38a7d614f1910f131b2fa",
    "sourceFingerprint": "4e54d4f7e69bc40542085ac56be1a111deb05cdd5df2a0147951eb7a14a70285",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_38_combo_math_v3",
      "rationale": "Tc and 9s remove different T9s suits. Three pairs remain for each blocked rank. Enumerating 1081 possible holdings leaves 11 matches. Only D gives this count.",
      "policyChecksum": "f9b7079b1195e7ba3028b93ad9315da10464fc44734440ded98b2630556ca366",
      "contentChecksum": "22ccd5874bfbdf5b12ec235af39b49a4218168b4be6bca0d9e05191f4fab7d59",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-39-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_39_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "45666197206888cea2cb2b1507fe47b98bb7336595812c81b85b24c5140d742c",
    "solutionFingerprint": "11d94a8b376932c92637a5e8a461717f154cd73ce49f4e1b46ea244347b04b4f",
    "sourceFingerprint": "43209f794dd5d3f8b856601de995ce810e55217e248156e57d92cc91b8c1e639",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_39_combo_math_v3",
      "rationale": "Td and Jd block the same JTs suit while Jh blocks another. Three suited T9 remain. Enumerating 1035 possible holdings leaves 14 matches. Only C gives this count.",
      "policyChecksum": "7cce5e04e42bec02e53296590c4dedd3a121556528d4543ea1ce2a96ebd5310e",
      "contentChecksum": "b9a0e26d7e500efeebc2d762e168ae4b4367eabbe45940c863ebc490d5a93cda",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-40-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_40_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "001979bc7ce40c8ca4bd4f797be7c52816dc06257e1843fff38a77f555bb0aac",
    "solutionFingerprint": "7a9521560542d6233148ca1f6b2977edd0185d5e1787d1800e437bdc5a8b4103",
    "sourceFingerprint": "5f0fd6af1a29fb898dd8be5eb53be3135a551599e23b99f62477908dec7751db",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_40_combo_math_v3",
      "rationale": "Two kings remain and four jacks are free. Two of eight KJ combinations are suited. Enumerating 1081 possible holdings leaves 15 matches. Only B gives this count.",
      "policyChecksum": "7b8352fc78b7c8dfe3ba5b6f97927b5c62b795f3ba1c9527b2d897711c6a2fbc",
      "contentChecksum": "a8d251a13cd4d149b561270f99c16fc964c3b2bfc6de725952cbfd2edb7f2a3e",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-41-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_41_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "038e36e02828b0e462950e284ec77a688a73d2cd07e75f6ab1e6795f888a1fb5",
    "solutionFingerprint": "135e19d36766807b2eda23aa654a406a5f6c7bcc6440df6c0056aa0af50cbccf",
    "sourceFingerprint": "317a8f31319182810b7174ca13a105ad988f58a37664480f4088b5797177e1db",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_41_combo_math_v3",
      "rationale": "Kc and Jd leave nine KJ combinations. Only hearts and spades match, leaving seven offsuit. Enumerating 1035 possible holdings leaves 18 matches. Only D gives this count.",
      "policyChecksum": "612479d215deed9d21e8db9c4b1c9d441f3cbb8afe6f7103264737b0ee93f7a7",
      "contentChecksum": "4e830fab13c42a40ff9f56fbb3114eec92f1bc91c9338f8ec2afbd8f737f31e1",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-42-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_42_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "fb6ed4fab3dd1d7ca364c91531a2f1e5d999eada95f16ed4a433369cc1ecf682",
    "solutionFingerprint": "a1e0fd4648c83e2033a64e13b0ae24d94043e562daf101c58c3edf9f9b730520",
    "sourceFingerprint": "775326d99ebe5983034b43450cae9c9c38d80d190da1701d0516dfab56472fbe",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_42_combo_math_v3",
      "rationale": "Ks and Jh leave diamonds and clubs for KJs. The other seven of nine KJ combinations are offsuit. Enumerating 990 possible holdings leaves 18 matches. Only D gives this count.",
      "policyChecksum": "13a58e922fb7007dfe5484d90b2f4bde0a8ff741bca2126e93f14c2ded190d28",
      "contentChecksum": "bf6267c6c75d94edb1fe7403b17b23e460baca65abf6a5c5039c798414effcab",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-43-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_43_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "6a3f4a43124bc4142715d91c0678180dfa57634e17ec3518087d366c3e9dcbed",
    "solutionFingerprint": "23689befff521ad867011c24f19b3add39274dead594758e360b4976c54143f8",
    "sourceFingerprint": "394e93047010b5cf7af3b529f1a9ec9c4b812cb9deac3dd0d239a709972b7ec2",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_43_combo_math_v3",
      "rationale": "Two tens leave just one pair. Jc still allows twelve combinations of KJ across both classes. Enumerating 1081 possible holdings leaves 19 matches. Only B gives this count.",
      "policyChecksum": "3976bb2ca00fa16ebdc9f67b660f1fb6b7ab3269ad5a32471c23768ff7ea9b2b",
      "contentChecksum": "8b1eb6bf036a9d1d2bdd40342383764152dba40c6afe588ea85df7722ec4f966",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-44-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_44_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "b79ae500c3da13b81de97ba81f47fef880d967a8ffea67aee54c92d53dce7df1",
    "solutionFingerprint": "719854035a7c4db9951835150d3d5b2953ef9e95217cf8df45a579315fca81f5",
    "sourceFingerprint": "b812ddf6a2cacf7b9196809387b643a23a9ce5426981c492cee13485c66a2b8f",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_44_combo_math_v3",
      "rationale": "A diamond is missing from each pair class. Three kings and four jacks make twelve KJ combinations. Enumerating 1035 possible holdings leaves 18 matches. Only D gives this count.",
      "policyChecksum": "d29cf6c293d055784239f41e198e54a1fd5f84f50af9f4b4bd71062878f5c267",
      "contentChecksum": "4f64e92fa659514568abcf2d92c2afeffe676b3d2d183e74e4c4e96d5dad12c2",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-45-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_45_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "6cb2bbde8a6904e7d7f2b3edc4ecca590d8a789e133d6b87b00fba4c681c9a5a",
    "solutionFingerprint": "41a0f327d6d5ea2b3679d48eca666a4aa1067edc04e204bac2641ac0f7cdf379",
    "sourceFingerprint": "6e7ab96d7c7b75352e4a4a2b8e84843f582d6300da01a55004ea64552214de1e",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_45_combo_math_v3",
      "rationale": "No king, ten or jack is exposed. The two pair classes add twelve to sixteen possible KJ. Enumerating 990 possible holdings leaves 28 matches. Only B gives this count.",
      "policyChecksum": "36092f5514400977da36015eb0e972c645e03d887f47f1bb9baca8ddd51d206c",
      "contentChecksum": "982890897a59b5f4b7ddd6dac0e67053672861334712149eafed795581aff340",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-46-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_46_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "d85d31bf9c27d4de4c74ca63bee2ed4d138a187a718eb7351e63ba24099c3462",
    "solutionFingerprint": "87c69f7bc9be9a3530cc572904b0bf874d826e2e5880a0246e62495758f733c8",
    "sourceFingerprint": "e9f9ce3c827d530e1ff92f6415e036eda4ae531c305873fee70e9db1b5d3b17f",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_46_combo_math_v3",
      "rationale": "Js and Jh leave two jacks. With three kings this gives six KJ, including two suited. Enumerating 1081 possible holdings leaves 15 matches. Only B gives this count.",
      "policyChecksum": "d4815a09fea470bcf6a6fa0557909b9cec749540a442396e5bdc4099bc99e8eb",
      "contentChecksum": "0bbc4ce79fb17c6f64c63d60468858d7e824d2378fbe300d97f1efff450837f9",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-47-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_47_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "03df08f54caa6c462cb1a0d3ded0b9fa5aff326c9cf5710df1d966afee5c5e31",
    "solutionFingerprint": "c66c1b5f9bee58693d689dd5c4f3e3a331b9204a18556fd775445f56e81c839c",
    "sourceFingerprint": "340f389963d11e4db0e304b32a0194618a55f5330c58f74d273f34c05358f6e0",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_47_combo_math_v3",
      "rationale": "Kc is the only relevant blocker. Six TT, three KK and twelve KJ survive. Enumerating 1035 possible holdings leaves 21 matches. Only A gives this count.",
      "policyChecksum": "4bb480e7416e57561dbf793ef05ceab6f6c4174e8679c433d27892200743e6ca",
      "contentChecksum": "9b0607712a6f5275cba9464d91eb8479bbfe123cb5a5becce06d45580fded116",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-48-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_48_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "794420bcf88718d1c23d8a6b8bf7f6131d95fba7c1c42eee5548106e3904a95e",
    "solutionFingerprint": "eb512bff6a6241aa755454075095dcf7452b1afef6f967654edc862b3e770962",
    "sourceFingerprint": "40cc808d8f1fac21110a66cc0f95159d3068a0663f5408320fdbd8aea6ede62b",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_48_combo_math_v3",
      "rationale": "Tc cuts TT to three. All sixteen KJ combinations and six KK remain. Enumerating 1081 possible holdings leaves 25 matches. Only D gives this count.",
      "policyChecksum": "2017d4f633e256327cf256eb58516aa271dd50133cc680d3fc6110db4e6a159b",
      "contentChecksum": "a702865e2926d1c474e4ea4d201e76f09cd67c622f60b0bab43ada97a5f2c509",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-49-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_49_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "9e37b5536b91fcafa678652337d961a80b1c26d165857e9995f1b0f6a6d7aa83",
    "solutionFingerprint": "26d1e042726b883ee53c42d54df5c258f0a1bc1508e2ff7c7740a6211372bcff",
    "sourceFingerprint": "ac36905f938a6621310bc0e97070edf5c3747fb3e1e27e5ac1fc726277e0088e",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_49_combo_math_v3",
      "rationale": "Jh and Jd leave eight KJ combinations. Td leaves three TT alongside six KK. Enumerating 1035 possible holdings leaves 17 matches. Only D gives this count.",
      "policyChecksum": "3c2462a4130f888d77561ab952dcdc78b40412ce8b0d40d158946321863460e9",
      "contentChecksum": "9ccd06519444477231cc41100d70609d00a47a08b30c4602c8154298feaf16f8",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-50-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_50_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "26552b0943965222943a84d9566f1e1869e7d140f1ed866414dfc8c5d321c5c1",
    "solutionFingerprint": "b52d146f71be4356ce0c4a09bcdf7068a64ae0c7d7d52a1abd45d0a921c7856e",
    "sourceFingerprint": "c9c53b0aa49db574a700ec2f1a96d830643bb89800a74c2ea977738fc42b2de4",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_50_combo_math_v3",
      "rationale": "Only 7c affects the range. It removes three pocket sevens and one club 87s. Enumerating 1081 possible holdings leaves 20 matches. Only C gives this count.",
      "policyChecksum": "b99ed45b02fab963ceb359392f2f600af21ed12e7b57d581cdb937ae961f854f",
      "contentChecksum": "dc504e8067bc834006072210948a4b61c9517c23c861dc04698127d9fcf46a77",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-51-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_51_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "16e34c21e2c22a8a9bdd67c9d711952021ae047dbdaac5322f6a4859117d6de3",
    "solutionFingerprint": "1af5df6cdf2f5246615c8bc475cb9898140629026863a9ff813a139d8c52c42f",
    "sourceFingerprint": "beed5ba7d750707b2b7822faaf6fcbd94e2047de2bd7b42aee97f19575933095",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_51_combo_math_v3",
      "rationale": "The 8s removes three pairs of eights and one combination from each suited class containing an eight. Enumerating 1035 possible holdings leaves 19 matches. Only A gives this count.",
      "policyChecksum": "439c50f56ca7f377f6cc327a3cad99be3e6042bd3dc6a8cbd463ac818697ebbb",
      "contentChecksum": "aa6871ca804f13317175d647c8456302b1130b42afb9b24583b2b00ae63ff432",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-52-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_52_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "ad15206cbcb3d144e44e96f2eaab41a458030e71f3c72a99f3755d735f04b521",
    "solutionFingerprint": "10ee4007298845626bf463f2609905bb95f4e7a92334817642c71c21717c62ed",
    "sourceFingerprint": "c48f8cdf45a6f840880cf2441ab367b00cf58e40a3ddb8a45dd55bad3219ef1e",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_52_combo_math_v3",
      "rationale": "Only 9s matters. It blocks one combination of T9s and one of 98s while both pairs remain intact. Enumerating 990 possible holdings leaves 22 matches. Only B gives this count.",
      "policyChecksum": "938f5cdb6b3d14f602fd270c03b16da24e93bdf868abe7ff42b394662833958b",
      "contentChecksum": "e1dd6e9e91b63bdd15a4afb6f4f48df9e3112c486a3cfe2d6bbb69d9570e718d",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-53-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_53_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "84fe78c65b90ff2e67f1f0484c089fef8cace1e105acf4b140269364f9d85f83",
    "solutionFingerprint": "999b48af9899cc34c24ba14ad629c843658f8e2beb37314ec71c4c69e3b75011",
    "sourceFingerprint": "2c7dcadba1f081eeb84e7768a7cf891869172f8c108ddc1a60540cb94e92f60c",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_53_combo_math_v3",
      "rationale": "The two tens and 9s block just two suits for T9s. Only spades are blocked for 98s. Enumerating 1081 possible holdings leaves 21 matches. Only B gives this count.",
      "policyChecksum": "9dd41759c7d743632601bf21780bf55abe78d392d270fe14c362812b195d716a",
      "contentChecksum": "b5303aa360fb42c1de59e02aeed31c5db439d9c3695814df6560e4955f3f603d",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-54-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_54_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "6a4e1287307756032c6516be9403044307dc6916a9ee4d4fb06e12f561f1e608",
    "solutionFingerprint": "d6b346cc5ac1cff96c99e884ce6d5efa5a838720f742c416d13040eab9f98328",
    "sourceFingerprint": "15695335c97951dcafc8e22b3e5bdd44ad05686a24102b60f175645a468574b3",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_54_combo_math_v3",
      "rationale": "Td is the only target blocker. Both pairs retain six each and only T9s loses a suit. Enumerating 1035 possible holdings leaves 23 matches. Only B gives this count.",
      "policyChecksum": "c44fcabe8a63fb5897bc64323c3d631a423a6e802a001da3c4f75ab9f1421a78",
      "contentChecksum": "ea3bb1e57ac1c149ccab52c8c131fb90f5d7edce9420dce54d4e94d7e8fa2e63",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-55-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_55_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "e9495f5a54a6521c26465da09a3ddf673c7a601d925cc61ea557a7faec3e4447",
    "solutionFingerprint": "1c34570b4eeec44045e5be22c726c5c531d89b98749e99916696a386f982ee35",
    "sourceFingerprint": "3dc40915c2862ef2e9188dd2a5615f3358e1545a15f6d65cb294b60d8b9a60b3",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_55_combo_math_v3",
      "rationale": "Only 8s remains. It makes no pair and can form one each of 98s and 87s. Three 77 and four T9s remain. Enumerating 990 possible holdings leaves 9 matches. Only A gives this count.",
      "policyChecksum": "63ce9315587a6707641b02abe46a2cec4ac331ab56946945fba5330cfb20a14f",
      "contentChecksum": "d79be151549ee962dad8d928bcc9cdb0137b8bef208f5dc0c1147df216e52d23",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-56-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_56_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "b25ef28e6159f83d6b220d3caff37507c83860d669b59b82f1a47897026ca7fc",
    "solutionFingerprint": "7e1866c6292a77be298cd78c05d4f682b1b93cb08cd563aa53469557718ac9e2",
    "sourceFingerprint": "4c99d167a9b4bc9da7a38e1ff15933deab28f37ac8021b6687dbc68f15db8055",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_56_combo_math_v3",
      "rationale": "No seven, eight, nine or ten is exposed. Twelve pairs and twelve suited hands survive. Enumerating 1081 possible holdings leaves 24 matches. Only A gives this count.",
      "policyChecksum": "35945a8764bd59b67518a293d83722c2f616ecaf95cd4b3c7cf78714a5868fea",
      "contentChecksum": "66e25cdb6e43718cb98f892f382da2f46123f33ad141a571ad137fec22d754e4",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-57-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_57_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "3aaff889a592eb827dee5095647b691ac2f870a4ac3ca6fca4d9e1f5012581ff",
    "solutionFingerprint": "106558123a59d768d0d365415e5ded7646dbcf11a77773e3974c2b9305965dc9",
    "sourceFingerprint": "136d5ed23c30162a578ee80321db1efed1659239d002c8592d16d11ea3ac0d24",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_57_combo_math_v3",
      "rationale": "The sole relevant blocker 9h removes one combination from each suited class containing a nine. Enumerating 1035 possible holdings leaves 22 matches. Only D gives this count.",
      "policyChecksum": "015f2a86c7ad986cedf140abfe0fc411b9cafb29d909e202ecfc08368614bf0d",
      "contentChecksum": "56f95ee8d7d0c74a4754c26fde1c1800f71569721210c5807321f82426c0191e",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-58-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_58_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "29e4c98d11aa1f7d3b47867078022c35b9ce914ecb2ee4a06f2217a6feb91fb7",
    "solutionFingerprint": "488cd8fe98373708e1b20bad2f616cac8c294b2a6c518f9aa8e2686572837c8a",
    "sourceFingerprint": "399b29669c40e8d35e0ef9ec95a4a8c84cc7ecf65a3ce6a64dbc9c1007a6882d",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_58_combo_math_v3",
      "rationale": "Clubs alone survive for 98s. Two eights leave one pair and two suits for 87s. Enumerating 1081 possible holdings leaves 12 matches. Only C gives this count.",
      "policyChecksum": "785c1891cd9bd22484548657e1125bbe3a1d0e82751c497d1ac307a3d037771d",
      "contentChecksum": "740bd15c480d9a117415ff1190e586f4876169a45d553ce26e965834b6c6ee04",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  },
  {
    "reviewId": "review-20261213-combo-counting-59-v3",
    "gameId": "adv-013",
    "questionId": "curated_adv-013_L1_math_59_combo_math_v3",
    "status": "approved",
    "questionFingerprint": "204cd8c96da6f9de56b487a99c0c0562001013f48e8e15e15af241a71b48b5d6",
    "solutionFingerprint": "ba7f2214d5902b4f1e4cfca1b9fc0c5765265edf19370940786c621d9f3456bf",
    "sourceFingerprint": "33445d9d9f484ecfe73949b5c87fa483dc1539228e55916a19cd05e4421286ae",
    "reviewer": {
      "id": "chatgpt:/root/content",
      "name": "ChatGPT arithmetic review agent"
    },
    "reviewedAt": "2026-12-13T11:28:15.159Z",
    "evidence": {
      "kind": "exact_arithmetic",
      "reference": "docs/training/reviews/2026-12-13-combo-counting.json#curated_adv-013_L1_math_59_combo_math_v3",
      "rationale": "Td removes one T9s. All sevens, eights and nines remain, keeping the other four classes intact. Enumerating 1035 possible holdings leaves 23 matches. Only A gives this count.",
      "policyChecksum": "aa71636410576819b775df74f5e2bcbde9bbf62c7484541a1ca0aa33a9e9be2b",
      "contentChecksum": "346f86880b27ce69ab63c00e1bd83786042956a2c82b141f3fab4e559f4c1550",
      "checks": {
        "choices": true,
        "answer": true,
        "explanation": true,
        "source": true
      }
    }
  }
]),
});
