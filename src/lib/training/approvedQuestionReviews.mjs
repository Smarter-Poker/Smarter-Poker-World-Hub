// Trusted editorial ledger, maintained through normal protected source review.
// Thirty Cooler Cage concepts were reviewed on 2026-12-09 and 2026-12-13.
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
  }
]),
});
