// Hand-authored Poker Academy activities for Course 2 teaching pages (English only).
// Keyed by lesson id, then by the 0-based reader page index from
// buildLessonReaderPages(lesson). Each page carries one activity built from
// what that page teaches. Dependency-free data module.
export const AUTHORED_ACTIVITIES = {
  "lesson-c2-a-1": {
    "0": {
      "en": {
        "type": "multi",
        "prompt": "Which of these belong in a real poker bankroll plan? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Money set aside only for poker"
          },
          {
            "id": "b",
            "label": "Topped up from rent money when needed"
          },
          {
            "id": "c",
            "label": "Sized from how confident you feel"
          },
          {
            "id": "d",
            "label": "Counted in buy-ins for your game"
          },
          {
            "id": "e",
            "label": "Sized from how much results swing"
          }
        ],
        "answer": [
          "a",
          "d",
          "e"
        ],
        "explain": "A bankroll is money set aside only for poker, counted in buy-ins and sized from how much results swing.",
        "wrong": {
          "b": "Rent and bills stay outside the bankroll, always.",
          "c": "Confidence does not change the swings. Size it from the variance of the game."
        }
      }
    },
    "1": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: if you lost your whole bankroll, you would have to skip a bill payment.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "f",
        "explain": "A bankroll is kept apart from rent, bills and savings, so losing it all would not change your everyday life.",
        "wrong": {
          "t": "If losing it touches your bills, it was never a bankroll. Bill money stays out of poker."
        }
      }
    },
    "2": {
      "en": {
        "type": "choice",
        "prompt": "You play 1/2, where one buy-in is 100 big blinds. You have 3,000 set aside. How many buy-ins is that?",
        "options": [
          {
            "id": "a",
            "label": "15 buy-ins"
          },
          {
            "id": "b",
            "label": "7.5 buy-ins"
          },
          {
            "id": "c",
            "label": "30 buy-ins"
          },
          {
            "id": "d",
            "label": "1,500 buy-ins"
          }
        ],
        "answer": "a",
        "explain": "One buy-in is 100 x 2 = 200, and 3,000 / 200 = 15 buy-ins.",
        "wrong": {
          "b": "That uses a buy-in of 400. One buy-in here is 200.",
          "c": "That uses 100 as the buy-in. At 1/2 the big blind is 2, so 100 big blinds is 200.",
          "d": "That divides by the big blind, not by a 100 big blind buy-in."
        }
      }
    },
    "3": {
      "en": {
        "type": "choice",
        "prompt": "A player wins 5 big blinds per 100 hands with a standard deviation of 80. What does the 80 describe?",
        "options": [
          {
            "id": "a",
            "label": "How far a typical 100 hands lands from the average"
          },
          {
            "id": "b",
            "label": "The average win every 100 hands"
          },
          {
            "id": "c",
            "label": "The most anyone can lose in 100 hands"
          },
          {
            "id": "d",
            "label": "How many buy-ins the bankroll needs"
          }
        ],
        "answer": "a",
        "explain": "Standard deviation measures the size of the swings: a typical 100 hands lands about 80 big blinds away from the 5 big blind average.",
        "wrong": {
          "b": "That is the win rate, 5 big blinds per 100 hands.",
          "c": "It is a typical swing, not a limit. Bigger swings still happen.",
          "d": "The bankroll comes from the formula, which uses the 80 as one of its inputs."
        }
      }
    },
    "4": {
      "en": {
        "type": "choice",
        "prompt": "You truly win 5 big blinds per 100 hands. Over 1,000 hands, what do you expect to win on average?",
        "options": [
          {
            "id": "a",
            "label": "5 big blinds"
          },
          {
            "id": "b",
            "label": "Exactly 50, guaranteed"
          },
          {
            "id": "c",
            "label": "500 big blinds"
          },
          {
            "id": "d",
            "label": "50 big blinds"
          }
        ],
        "answer": "d",
        "explain": "5 big blinds every 100 hands is 5 x 10 = 50 big blinds over 1,000 hands, while a single 100 hands can still swing about 80 either way.",
        "wrong": {
          "a": "That is the win for only 100 hands. 1,000 hands is ten times as many.",
          "b": "Win rate is an average. Swings of 80 per 100 hands make any short stretch unpredictable.",
          "c": "That is 5 big blinds per 10 hands, ten times too fast."
        }
      }
    },
    "5": {
      "en": {
        "type": "choice",
        "prompt": "What makes your risk of ruin smaller?",
        "options": [
          {
            "id": "a",
            "label": "Playing higher stakes with the same money"
          },
          {
            "id": "b",
            "label": "Playing longer sessions"
          },
          {
            "id": "c",
            "label": "Feeling sure you will win"
          },
          {
            "id": "d",
            "label": "A bigger bankroll in buy-ins"
          }
        ],
        "answer": "d",
        "explain": "Risk of ruin is the chance a losing stretch takes the whole bankroll before your edge shows. More buy-ins means a smaller chance.",
        "wrong": {
          "a": "Higher stakes means fewer buy-ins, so the risk grows.",
          "b": "Session length does not change how many buy-ins you can lose.",
          "c": "Confidence does not change the math of swings."
        }
      }
    },
    "6": {
      "en": {
        "type": "choice",
        "prompt": "Your win rate drops from 5 to 2 big blinds per 100 hands. About how many buy-ins do you need for a 1% risk of ruin?",
        "options": [
          {
            "id": "a",
            "label": "About 20 buy-ins"
          },
          {
            "id": "b",
            "label": "About 12 buy-ins"
          },
          {
            "id": "c",
            "label": "About 73.7 buy-ins"
          },
          {
            "id": "d",
            "label": "About 29.5 buy-ins"
          }
        ],
        "answer": "c",
        "explain": "A smaller edge needs far more money: about 73.7 buy-ins for 1% risk, and 30 buy-ins leaves about a 15.3% risk.",
        "wrong": {
          "a": "With 20 or even 30 buy-ins, this smaller winner faces a large risk of going broke.",
          "b": "A smaller edge never needs fewer buy-ins than a bigger one.",
          "d": "That is the 1% figure for a 5 big blind winner. A 2 big blind edge needs much more."
        }
      }
    },
    "7": {
      "en": {
        "type": "multi",
        "prompt": "Which statements match how players set cash-game bankrolls? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Many keep 30 or more buy-ins"
          },
          {
            "id": "b",
            "label": "20 buy-ins is a floor, not a target"
          },
          {
            "id": "c",
            "label": "20 buy-ins is the goal to aim for"
          },
          {
            "id": "d",
            "label": "True win rate stays unknown for long"
          }
        ],
        "answer": [
          "a",
          "b",
          "d"
        ],
        "explain": "Nobody knows their true win rate after a few thousand hands, so many keep 30 or more buy-ins and treat 20 as a floor.",
        "wrong": {
          "c": "The page calls 20 a floor. You want to sit above it, not aim for it."
        }
      }
    },
    "8": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: a big enough bankroll keeps a losing player in the game forever.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "f",
        "explain": "The risk of ruin of a losing player is 100% over time. A bankroll protects a winner from bad luck, it does not create an edge.",
        "wrong": {
          "t": "No bankroll can survive a negative win rate. Over time it all goes."
        }
      }
    },
    "9": {
      "en": {
        "type": "choice",
        "prompt": "You cash in 15% of tournaments. About how often will you go 10 entries in a row with no cash?",
        "options": [
          {
            "id": "a",
            "label": "About 85%"
          },
          {
            "id": "b",
            "label": "About 1.5%"
          },
          {
            "id": "c",
            "label": "About 19.7%"
          },
          {
            "id": "d",
            "label": "About 3.9%"
          }
        ],
        "answer": "c",
        "explain": "The chance of missing once is 85%, and 0.85 to the 10th power is about 19.7%, roughly one stretch in five.",
        "wrong": {
          "a": "That is the chance of missing just one entry, not ten in a row.",
          "b": "That is far too low. Missing is the normal result when only 15% of entries cash.",
          "d": "That is the chance of 20 entries in a row with no cash."
        }
      }
    },
    "10": {
      "en": {
        "type": "choice",
        "prompt": "How many buy-ins do tournament players commonly keep for the events they play?",
        "options": [
          {
            "id": "a",
            "label": "About 10"
          },
          {
            "id": "b",
            "label": "Fewer for very large fields"
          },
          {
            "id": "c",
            "label": "100 or more"
          },
          {
            "id": "d",
            "label": "20 to 30"
          }
        ],
        "answer": "c",
        "explain": "A few deep runs pay for many empty entries, so tournament players keep 100 or more buy-ins, and more for very large fields.",
        "wrong": {
          "a": "Ten straight misses happen about 19.7% of the time for a solid player. Ten buy-ins would not last.",
          "b": "Larger fields swing more, so they need more buy-ins, not fewer.",
          "d": "That is the cash-game range. Tournaments swing far more."
        }
      }
    },
    "11": {
      "en": {
        "type": "order",
        "prompt": "A 5 big blind per 100 winner with swings of 80. Put these bankrolls from smallest to largest.",
        "options": [
          {
            "id": "a",
            "label": "At 2 per 100, 1% risk: about 73.7"
          },
          {
            "id": "b",
            "label": "1% risk: about 29.5 buy-ins"
          },
          {
            "id": "c",
            "label": "5% risk: about 19.2 buy-ins"
          }
        ],
        "answer": [
          "c",
          "b",
          "a"
        ],
        "explain": "About 19.2 buy-ins keeps the risk near 5% and 29.5 keeps it near 1%. A 2 big blind winner needs about 73.7 for the same 1%."
      }
    }
  },
  "lesson-c2-a-2": {
    "0": {
      "en": {
        "type": "order",
        "prompt": "Put the steps of a planned shot in order.",
        "options": [
          {
            "id": "a",
            "label": "Play the bigger game"
          },
          {
            "id": "b",
            "label": "Write the line for moving back down"
          },
          {
            "id": "c",
            "label": "Move down when the shot budget is gone"
          },
          {
            "id": "d",
            "label": "Pick how many buy-ins to risk"
          }
        ],
        "answer": [
          "d",
          "b",
          "a",
          "c"
        ],
        "explain": "Every number is fixed before you sit: the shot budget and the move-down line come first, then you play and follow them."
      }
    },
    "1": {
      "en": {
        "type": "multi",
        "prompt": "When does a shot end? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "The shot budget is gone"
          },
          {
            "id": "b",
            "label": "Your bankroll now supports the bigger game"
          },
          {
            "id": "c",
            "label": "You feel the cards are running cold"
          },
          {
            "id": "d",
            "label": "You lose one big pot"
          }
        ],
        "answer": [
          "a",
          "b"
        ],
        "explain": "A shot ends when the set-aside part is gone, or when the bankroll supports the bigger game on its own.",
        "wrong": {
          "c": "Count a shot by buy-ins lost, never by how unlucky it felt.",
          "d": "One pot is not the rule. Count buy-ins lost against the shot budget."
        }
      }
    },
    "2": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: a shot puts your whole bankroll on the bigger game.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "f",
        "explain": "The point of a shot is to try a tougher game without risking the bankroll that keeps you in your normal game.",
        "wrong": {
          "t": "Only a small set-aside part is risked. The rest keeps you in your normal game."
        }
      }
    },
    "3": {
      "en": {
        "type": "choice",
        "prompt": "Your bankroll is 7,500. How many buy-ins is that at 1/2 (buy-in 200) and at 2/5 (buy-in 500)?",
        "options": [
          {
            "id": "a",
            "label": "37.5 at 1/2, 15 at 2/5"
          },
          {
            "id": "b",
            "label": "15 at 1/2, 37.5 at 2/5"
          },
          {
            "id": "c",
            "label": "75 at 1/2, 30 at 2/5"
          },
          {
            "id": "d",
            "label": "37.5 at both games"
          }
        ],
        "answer": "a",
        "explain": "7,500 / 200 = 37.5 and 7,500 / 500 = 15. The same money is far fewer buy-ins at the bigger game.",
        "wrong": {
          "b": "Those are swapped. The bigger buy-in gives fewer buy-ins.",
          "c": "That divides by 100 and 250. Divide by the full buy-ins, 200 and 500.",
          "d": "A bigger buy-in means fewer buy-ins from the same money."
        }
      }
    },
    "4": {
      "en": {
        "type": "choice",
        "prompt": "You hold 8,000 and play 1/2 (buy-in 200). You lose a 3 buy-in shot at 2/5 (buy-in 500). How many 1/2 buy-ins remain?",
        "options": [
          {
            "id": "a",
            "label": "37 buy-ins"
          },
          {
            "id": "b",
            "label": "32.5 buy-ins"
          },
          {
            "id": "c",
            "label": "13 buy-ins"
          },
          {
            "id": "d",
            "label": "40 buy-ins"
          }
        ],
        "answer": "b",
        "explain": "3 x 500 = 1,500 lost, so 6,500 remains, and 6,500 / 200 = 32.5 buy-ins of 1/2.",
        "wrong": {
          "a": "That subtracts three 1/2 buy-ins. The shot was played at 2/5, where a buy-in is 500.",
          "c": "That counts 2/5 buy-ins. Back at 1/2, divide by 200.",
          "d": "That ignores the 1,500 lost on the shot."
        }
      }
    },
    "5": {
      "en": {
        "type": "scenario",
        "prompt": "Your rule: play 2/5 while you hold 25 buy-ins of 2/5, drop to 1/2 below 20. The 2/5 buy-in is 500. What do you do?",
        "scenario": {
          "note": "Bankroll now 9,000 after a losing week at 2/5"
        },
        "options": [
          {
            "id": "a",
            "label": "Stay, the losses were bad luck"
          },
          {
            "id": "b",
            "label": "Move up to 5/10 for a bigger shot"
          },
          {
            "id": "c",
            "label": "Drop to 1/2 as the rule says"
          },
          {
            "id": "d",
            "label": "Stay at 2/5 to win it back"
          }
        ],
        "answer": "c",
        "explain": "9,000 / 500 = 18 buy-ins of 2/5, below the 20 line, so you drop to 1/2 as written. Moving down is part of the plan, not a defeat.",
        "wrong": {
          "a": "Count by buy-ins lost, never by how unlucky the hands felt.",
          "b": "A shrinking bankroll never justifies a bigger game.",
          "d": "Chasing is exactly what the written line prevents. 18 buy-ins is below 20."
        }
      }
    },
    "6": {
      "en": {
        "type": "multi",
        "prompt": "You still have budget left in your shot. Which of these are reasons to stop early anyway? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "The table is tougher than you expected"
          },
          {
            "id": "b",
            "label": "You lost one pot to a lucky river"
          },
          {
            "id": "c",
            "label": "You are playing scared"
          },
          {
            "id": "d",
            "label": "You are chasing losses"
          }
        ],
        "answer": [
          "a",
          "c",
          "d"
        ],
        "explain": "Playing scared or chasing means the shot is no longer a fair test, so you move down even with budget left.",
        "wrong": {
          "b": "One lucky river is normal variance, not a reason by itself."
        }
      }
    },
    "7": {
      "en": {
        "type": "choice",
        "prompt": "You won 4 buy-ins at 1/2 this week. A friend says move up to 2/5 for good. Best answer?",
        "options": [
          {
            "id": "a",
            "label": "Yes, but bring the whole bankroll"
          },
          {
            "id": "b",
            "label": "Yes, you are clearly too good for 1/2"
          },
          {
            "id": "c",
            "label": "Not yet: a good week is normal swing"
          }
        ],
        "answer": "c",
        "explain": "A few good weeks are well inside normal swings. Move up when the bankroll in buy-ins supports it, or by a planned shot.",
        "wrong": {
          "a": "That risks the money that keeps you in your normal game.",
          "b": "One week cannot show your true win rate."
        }
      }
    },
    "8": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: with 6,000 at 1/2, losing a 3 buy-in shot at 2/5 still leaves you above a 20 buy-in floor at 1/2.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "t",
        "explain": "6,000 - 1,500 = 4,500, which is 22.5 buy-ins of 200, still above 20.",
        "wrong": {
          "f": "Check the math: 4,500 / 200 = 22.5 buy-ins, above 20."
        }
      }
    }
  },
  "lesson-c2-a-3": {
    "0": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: a few thousand hands tell you your true win rate.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "f",
        "explain": "A few thousand hands tell you very little. Read your win rate together with its range.",
        "wrong": {
          "t": "Swings are far too large. A short sample can sit well above or below your true rate."
        }
      }
    },
    "1": {
      "en": {
        "type": "multi",
        "prompt": "What goes in every session entry? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Live or online"
          },
          {
            "id": "b",
            "label": "Only the sessions you won"
          },
          {
            "id": "c",
            "label": "Date, game and stakes"
          },
          {
            "id": "d",
            "label": "Start and end time"
          }
        ],
        "answer": [
          "a",
          "c",
          "d"
        ],
        "explain": "A complete log records every session the same way: date, game, stakes, live or online, and start and end time.",
        "wrong": {
          "b": "A log is only useful if it is complete, losing nights included."
        }
      }
    },
    "2": {
      "en": {
        "type": "choice",
        "prompt": "You played a 4 hour live session at a full table. About how many hands is that?",
        "options": [
          {
            "id": "a",
            "label": "About 1,000 hands"
          },
          {
            "id": "b",
            "label": "About 120 hands"
          },
          {
            "id": "c",
            "label": "About 30 hands"
          },
          {
            "id": "d",
            "label": "About 400 hands"
          }
        ],
        "answer": "b",
        "explain": "Live, about 30 hands per hour is a common estimate for a full table: 4 x 30 = 120 hands.",
        "wrong": {
          "a": "Far too many for a live table in 4 hours.",
          "c": "That is one hour. You played four.",
          "d": "That is an online pace. Live tables are much slower."
        }
      }
    },
    "3": {
      "en": {
        "type": "choice",
        "prompt": "You are up 640 after 40 hours of play. What is your hourly rate?",
        "options": [
          {
            "id": "a",
            "label": "16 per hour"
          },
          {
            "id": "b",
            "label": "6.4 per hour"
          },
          {
            "id": "c",
            "label": "1.6 per hour"
          },
          {
            "id": "d",
            "label": "0.06 per hour"
          }
        ],
        "answer": "a",
        "explain": "Per hour is result / hours: 640 / 40 = 16 per hour.",
        "wrong": {
          "b": "That divides by 100. Divide by the 40 hours you played.",
          "c": "Check the division: 640 / 40 = 16.",
          "d": "That divides the hours by the result. Divide the result by the hours."
        }
      }
    },
    "4": {
      "en": {
        "type": "choice",
        "prompt": "You are up 300 big blinds over 15,000 hands. What is your win rate per 100 hands?",
        "options": [
          {
            "id": "a",
            "label": "0.02 big blinds per 100"
          },
          {
            "id": "b",
            "label": "2 big blinds per 100"
          },
          {
            "id": "c",
            "label": "20 big blinds per 100"
          },
          {
            "id": "d",
            "label": "5 big blinds per 100"
          }
        ],
        "answer": "b",
        "explain": "300 / 15,000 x 100 = 2 big blinds per 100 hands.",
        "wrong": {
          "a": "That is per hand. Multiply by 100.",
          "c": "Off by ten. 15,000 hands is 150 blocks of 100.",
          "d": "That needs 750 big blinds over 15,000 hands."
        }
      }
    },
    "5": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: after 10,000 hands, a measured 15 big blinds per 100 proves you are a big winner.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "f",
        "explain": "A real 5 big blind winner could measure anywhere from about -10.7 to 20.7 after 10,000 hands, so 15 proves little.",
        "wrong": {
          "t": "Short samples flatter some players. 15 sits inside the normal range of a 5 big blind winner."
        }
      }
    },
    "6": {
      "en": {
        "type": "choice",
        "prompt": "You lost 4 buy-ins tonight to three bad beats. What goes in the log?",
        "options": [
          {
            "id": "a",
            "label": "Stop logging until the run ends"
          },
          {
            "id": "b",
            "label": "The full loss, like any other night"
          },
          {
            "id": "c",
            "label": "Nothing, it was just bad luck"
          },
          {
            "id": "d",
            "label": "Half the loss, since luck caused it"
          }
        ],
        "answer": "b",
        "explain": "A log with gaps describes the player you wish you were. Record every losing night in full, on the day you play it.",
        "wrong": {
          "a": "Never stop logging after a bad week.",
          "c": "Leaving out unlucky nights makes your log flatter you.",
          "d": "There is no luck discount. Record the real numbers."
        }
      }
    },
    "7": {
      "en": {
        "type": "multi",
        "prompt": "Which patterns can your log show you to act on? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "What time your focus slips"
          },
          {
            "id": "b",
            "label": "Which seat number is lucky"
          },
          {
            "id": "c",
            "label": "Which games you do best in"
          },
          {
            "id": "d",
            "label": "How often you broke your stop rules"
          }
        ],
        "answer": [
          "a",
          "c",
          "d"
        ],
        "explain": "A complete log shows where you do best, when focus fades and how often you broke your own stop rules.",
        "wrong": {
          "b": "Seat numbers carry no luck. Look for patterns you can act on."
        }
      }
    },
    "8": {
      "en": {
        "type": "choice",
        "prompt": "Up 600 big blinds over 12,000 hands, with swings of 80 per 100. Where could your true rate reasonably sit?",
        "options": [
          {
            "id": "a",
            "label": "About 0 to 10 per 100"
          },
          {
            "id": "b",
            "label": "About -9.3 to 19.3 per 100"
          },
          {
            "id": "c",
            "label": "Exactly 5 per 100"
          },
          {
            "id": "d",
            "label": "About 4.5 to 5.5 per 100"
          }
        ],
        "answer": "b",
        "explain": "Your measured rate is 5 per 100, but with 12,000 hands the true rate could reasonably be anywhere from about -9.3 to 19.3.",
        "wrong": {
          "a": "Still too narrow. The real range even includes losing rates.",
          "c": "5 is only the measured rate. The sample is too small to pin it down.",
          "d": "Far too narrow for 12,000 hands with swings of 80."
        }
      }
    }
  },
  "lesson-c2-a-4": {
    "0": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: counted per 100 hands, rake can be larger than a typical winner's edge.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "t",
        "explain": "Rake comes out of pots and entries every hand, and over 100 hands it can exceed what a typical winner earns.",
        "wrong": {
          "f": "Count it per 100 hands: the house can take more than a winner keeps."
        }
      }
    },
    "1": {
      "en": {
        "type": "scenario",
        "prompt": "Live 1/2, 10% rake. Everyone folds to you in the big blind before the flop. How much rake comes out?",
        "scenario": {
          "position": "BB",
          "pot": 3,
          "note": "Pot ends before the flop"
        },
        "options": [
          {
            "id": "a",
            "label": "10% of 3"
          },
          {
            "id": "b",
            "label": "The full cap"
          },
          {
            "id": "c",
            "label": "Often none: the pot ended preflop"
          }
        ],
        "answer": "c",
        "explain": "Many rooms take no rake from a pot that ends before the flop. Rake is a percentage of each pot, up to the cap.",
        "wrong": {
          "a": "Many rooms do not rake pots that end before the flop.",
          "b": "The cap is a maximum, and this pot is tiny and unflopped."
        }
      }
    },
    "2": {
      "en": {
        "type": "choice",
        "prompt": "Rake is 10% up to a cap of 5. How much does an 80 pot pay?",
        "options": [
          {
            "id": "a",
            "label": "8"
          },
          {
            "id": "b",
            "label": "4"
          },
          {
            "id": "c",
            "label": "10"
          },
          {
            "id": "d",
            "label": "5"
          }
        ],
        "answer": "d",
        "explain": "10% of 80 is 8, but the cap stops it at 5. That is only 6.25% of the pot, while small pots pay the full 10%.",
        "wrong": {
          "a": "The cap is 5, so the house never takes more than 5.",
          "b": "That is the rake on a 40 pot.",
          "c": "That is more than 10% of 80 and more than the cap."
        }
      }
    },
    "3": {
      "en": {
        "type": "choice",
        "prompt": "A 1/2 table pays the house 2 per hand on average, shared by 10 players. How many big blinds per 100 hands does each seat pay?",
        "options": [
          {
            "id": "a",
            "label": "10 big blinds per 100"
          },
          {
            "id": "b",
            "label": "100 big blinds per 100"
          },
          {
            "id": "c",
            "label": "20 big blinds per 100"
          },
          {
            "id": "d",
            "label": "1 big blind per 100"
          }
        ],
        "answer": "a",
        "explain": "2 / 2 = 1 big blind per hand, or 100 big blinds per 100 hands for the table, and 100 / 10 = 10 per seat: twice a solid winner’s 5.",
        "wrong": {
          "b": "That is the whole table. Share it across the 10 players.",
          "c": "That counts the 2 rake as 2 big blinds. At 1/2, 2 chips is 1 big blind.",
          "d": "That is one hand for the whole table. Count 100 hands, then share them across 10 players."
        }
      }
    },
    "4": {
      "en": {
        "type": "multi",
        "prompt": "Which costs should you count in your results? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Nothing online, the rake is tiny"
          },
          {
            "id": "b",
            "label": "Dealer tips"
          },
          {
            "id": "c",
            "label": "Online rake over many hands"
          },
          {
            "id": "d",
            "label": "Rake taken from your pots"
          }
        ],
        "answer": [
          "b",
          "c",
          "d"
        ],
        "explain": "Rake and dealer tips both come out of your winnings. Online rake per hand is smaller, but many more hands per hour add up.",
        "wrong": {
          "a": "Small per hand, but many more hands per hour, so it still adds up."
        }
      }
    },
    "5": {
      "en": {
        "type": "choice",
        "prompt": "Which tournament keeps the largest share of what you pay in the prize pool?",
        "options": [
          {
            "id": "a",
            "label": "50 + 6"
          },
          {
            "id": "b",
            "label": "200 + 15"
          },
          {
            "id": "c",
            "label": "100 + 12"
          }
        ],
        "answer": "b",
        "explain": "200 + 15 sends 15 of 215 to the house, about 7%. 100 + 12 and 50 + 6 both take about 10.7%.",
        "wrong": {
          "a": "6 of 56 is about 10.7%, a bigger fee share.",
          "c": "12 of 112 is about 10.7%, a bigger fee share."
        }
      }
    },
    "6": {
      "en": {
        "type": "scenario",
        "prompt": "Rake is 10% up to 5. Three players limp, you hold a weak offsuit hand in late position. What wastes the least to the rake?",
        "scenario": {
          "position": "CO",
          "heroCards": [
            "Jc",
            "4d"
          ],
          "pot": 9,
          "toCall": 2
        },
        "options": [
          {
            "id": "a",
            "label": "Call and decide later"
          },
          {
            "id": "b",
            "label": "Limp along to see a flop"
          },
          {
            "id": "c",
            "label": "Fold this weak hand"
          }
        ],
        "answer": "c",
        "explain": "Small pots won without a showdown pay the full percentage. Tight, purposeful play wastes less to the rake.",
        "wrong": {
          "a": "Weak hands in loose limped pots are expensive for everyone.",
          "b": "Calling many small pots \"to see a flop\" pays full-percentage rake for nothing."
        }
      }
    },
    "7": {
      "en": {
        "type": "choice",
        "prompt": "Two 1/2 games look equally soft. Game one rakes 10% to 5, game two rakes 5% to 3. Which leaves more for the players?",
        "options": [
          {
            "id": "a",
            "label": "Game one, bigger pots"
          },
          {
            "id": "b",
            "label": "No difference"
          },
          {
            "id": "c",
            "label": "Game two, the lower rake"
          }
        ],
        "answer": "c",
        "explain": "When games look equally soft, the one with the lower rake leaves more money on the table for the players.",
        "wrong": {
          "a": "The bigger cap takes more out of every pot, not less.",
          "b": "Rake comes out of every pot, so the lower one always leaves more."
        }
      }
    },
    "8": {
      "en": {
        "type": "choice",
        "prompt": "A 1/2 table pays the house 4 per hand on average, shared by 8 players. How many big blinds per 100 hands per seat?",
        "options": [
          {
            "id": "a",
            "label": "50 big blinds per 100"
          },
          {
            "id": "b",
            "label": "25 big blinds per 100"
          },
          {
            "id": "c",
            "label": "200 big blinds per 100"
          },
          {
            "id": "d",
            "label": "16.7 big blinds per 100"
          }
        ],
        "answer": "b",
        "explain": "4 / 2 = 2 big blinds per hand, or 200 per 100 hands, and 200 / 8 = 25 big blinds per 100 hands per seat.",
        "wrong": {
          "a": "That counts the 4 rake as 4 big blinds. At 1/2, 4 chips is 2 big blinds.",
          "c": "That is the whole table. Share it across 8 players.",
          "d": "That is the 3-per-hand, 9-player example from the page."
        }
      }
    }
  },
  "lesson-c2-a-5": {
    "0": {
      "en": {
        "type": "multi",
        "prompt": "What should you look for when you choose a game and seat? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "The toughest table, to test yourself"
          },
          {
            "id": "b",
            "label": "The softest game available"
          },
          {
            "id": "c",
            "label": "Aggressive players to your left"
          },
          {
            "id": "d",
            "label": "Loose players acting before you"
          }
        ],
        "answer": [
          "b",
          "d"
        ],
        "explain": "Your results depend on your opponents as much as your play: pick the softest game and a seat with loose players acting before you.",
        "wrong": {
          "a": "Playing a tough game to prove you can is a cost, not a strategy.",
          "c": "They act after you and raise behind you. You want them on your right."
        }
      }
    },
    "1": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: sitting with players who make bigger mistakes widens your edge even if you change nothing about your play.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "t",
        "explain": "Your edge is the gap between your decisions and theirs, so weaker opponents widen it on their own.",
        "wrong": {
          "f": "Edge is relative. The same play earns more against weaker opponents."
        }
      }
    },
    "2": {
      "en": {
        "type": "multi",
        "prompt": "You watch a table while you wait. Which signs say it is a good game? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Most pots end after one raise"
          },
          {
            "id": "b",
            "label": "Four or five players see most flops"
          },
          {
            "id": "c",
            "label": "Big stacks in front of loose players"
          },
          {
            "id": "d",
            "label": "Players call to the river with weak pairs"
          }
        ],
        "answer": [
          "b",
          "c",
          "d"
        ],
        "explain": "Many players seeing each flop and calling down with weak pairs usually means a good game.",
        "wrong": {
          "a": "Raise-or-fold tables are usually the toughest kind."
        }
      }
    },
    "3": {
      "en": {
        "type": "choice",
        "prompt": "Which table is usually the toughest?",
        "options": [
          {
            "id": "a",
            "label": "Big stacks in front of loose players"
          },
          {
            "id": "b",
            "label": "Quiet, tight players who raise or fold"
          },
          {
            "id": "c",
            "label": "Loose players calling down with weak pairs"
          }
        ],
        "answer": "b",
        "explain": "A table full of quiet, tight players who raise or fold usually has the fewest big mistakes to win from.",
        "wrong": {
          "a": "That means more chips to win with your strong hands.",
          "c": "That is usually a good sign for you."
        }
      }
    },
    "4": {
      "en": {
        "type": "choice",
        "prompt": "A loose player sits in the cutoff, directly to your right, and you are on the button. What does this seat give you?",
        "options": [
          {
            "id": "a",
            "label": "You see their action before you decide"
          },
          {
            "id": "b",
            "label": "They see your action before they decide"
          },
          {
            "id": "c",
            "label": "Nothing, seats make no difference"
          }
        ],
        "answer": "a",
        "explain": "A player directly to your right acts just before you, so you can raise to isolate them and play the pot with position.",
        "wrong": {
          "b": "That would be true if they sat on your left.",
          "c": "Who acts before you changes every decision you make against them."
        }
      }
    },
    "5": {
      "en": {
        "type": "scenario",
        "prompt": "A seat opens at your table. An aggressive player raises most hands. Which seat do you want?",
        "scenario": {
          "note": "Seat A is directly on their left. Seat B is directly on their right."
        },
        "options": [
          {
            "id": "a",
            "label": "Stay put, seats never matter"
          },
          {
            "id": "b",
            "label": "Seat B, on their right"
          },
          {
            "id": "c",
            "label": "Seat A, on their left"
          }
        ],
        "answer": "c",
        "explain": "On their left, you act after them, so you see their raise first. On their right, they raise behind you on most hands.",
        "wrong": {
          "a": "Seat changes are a normal request and can help a lot.",
          "b": "Then they act after you and raise behind you on most hands."
        }
      }
    },
    "6": {
      "en": {
        "type": "choice",
        "prompt": "The loose players have left and the game is now tight and aggressive. What is a good move?",
        "options": [
          {
            "id": "a",
            "label": "Stay to prove you can beat them"
          },
          {
            "id": "b",
            "label": "Play looser to make it a loose game"
          },
          {
            "id": "c",
            "label": "Ask for a table change or stop"
          }
        ],
        "answer": "c",
        "explain": "Tables change. When the game turns tight and aggressive, it is fine to ask for a table change or end the session.",
        "wrong": {
          "a": "Proving yourself is a cost, not a strategy.",
          "b": "You cannot make a tough table soft by loosening up."
        }
      }
    },
    "7": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: playing a tough game to prove you can is a sound strategy.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "f",
        "explain": "Protect your bankroll by playing where your edge is largest. A tough game shrinks that edge.",
        "wrong": {
          "t": "It is a cost, not a strategy. Your edge is largest against weaker players."
        }
      }
    },
    "8": {
      "en": {
        "type": "scenario",
        "prompt": "Two 1/2 tables have open seats. Which do you choose?",
        "scenario": {
          "note": "Table 1: four or five players see most flops and several call to the river. Table 2: most pots end with one raise."
        },
        "options": [
          {
            "id": "a",
            "label": "Table 2, the raise-or-fold one"
          },
          {
            "id": "b",
            "label": "Either, it makes no difference"
          },
          {
            "id": "c",
            "label": "Table 1, the loose one"
          }
        ],
        "answer": "c",
        "explain": "Loose tables where many players see flops and call down usually offer more chances to win chips with good hands.",
        "wrong": {
          "a": "One-raise pots mean tight, solid opponents: usually the tougher game.",
          "b": "Opponents decide your edge as much as your own play."
        }
      }
    }
  },
  "lesson-c2-b-1": {
    "0": {
      "en": {
        "type": "order",
        "prompt": "Put the steps of narrowing a range in order.",
        "options": [
          {
            "id": "a",
            "label": "Count what is left in combos"
          },
          {
            "id": "b",
            "label": "Drop hands that skip each later action"
          },
          {
            "id": "c",
            "label": "List every hand for the first action"
          }
        ],
        "answer": [
          "c",
          "b",
          "a"
        ],
        "explain": "Start wide with every hand that takes the first action, filter out what would not take each later action, then count the rest in combos."
      }
    },
    "1": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: reading a range means picking the one hand your opponent most likely holds.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "f",
        "explain": "A range is a group of hands. You build it carefully, then shrink it with each action.",
        "wrong": {
          "t": "Pinning one hand is exactly what range reading avoids. Keep the whole group."
        }
      }
    },
    "2": {
      "en": {
        "type": "multi",
        "prompt": "A tight player raises first from early position. Which hands are in the range from the page? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Pocket sevens"
          },
          {
            "id": "b",
            "label": "Pocket deuces"
          },
          {
            "id": "c",
            "label": "Suited nine-eight"
          },
          {
            "id": "d",
            "label": "Suited king-queen"
          },
          {
            "id": "e",
            "label": "Ace-queen"
          }
        ],
        "answer": [
          "a",
          "d",
          "e"
        ],
        "explain": "The range is sevens to aces, ace-king, ace-queen, suited ace-jack and suited king-queen.",
        "wrong": {
          "b": "Small pairs below sevens are not in this tight early range.",
          "c": "Suited connectors like this are not in this tight early range."
        }
      }
    },
    "3": {
      "en": {
        "type": "choice",
        "prompt": "Count the combos: tens or better (TT, JJ, QQ, KK, AA) plus every ace-king.",
        "options": [
          {
            "id": "a",
            "label": "34 combos"
          },
          {
            "id": "b",
            "label": "46 combos"
          },
          {
            "id": "c",
            "label": "11 combos"
          },
          {
            "id": "d",
            "label": "42 combos"
          }
        ],
        "answer": "b",
        "explain": "Each pair has 6 combos, so 5 pairs make 30, and ace-king has 16 (4 suited, 12 offsuit): 46 combos.",
        "wrong": {
          "a": "That counts ace-king as 4. Suited and offsuit together make 16.",
          "c": "That counts hands, not combos. Each pair has 6 combos.",
          "d": "That counts ace-king as 12, offsuit only. Add the 4 suited combos."
        }
      }
    },
    "4": {
      "en": {
        "type": "multi",
        "prompt": "The flop is K♠ 8♥ 3♦. Which hands in the raiser’s range are now sets? Pick every one.",
        "scenario": {
          "board": [
            "Ks",
            "8h",
            "3d"
          ]
        },
        "options": [
          {
            "id": "a",
            "label": "Pocket kings"
          },
          {
            "id": "b",
            "label": "Pocket aces"
          },
          {
            "id": "c",
            "label": "Pocket eights"
          },
          {
            "id": "d",
            "label": "Ace-king"
          },
          {
            "id": "e",
            "label": "Pocket sevens"
          }
        ],
        "answer": [
          "a",
          "c"
        ],
        "explain": "Only pairs that match a board card make three of a kind: kings and eights, 3 combos each, 6 combos in all.",
        "wrong": {
          "b": "Aces are a pair above the board, an overpair, not three of a kind.",
          "d": "Ace-king makes top pair, which is one pair.",
          "e": "No seven is on the board, so sevens are still one pair."
        }
      }
    },
    "5": {
      "en": {
        "type": "scenario",
        "prompt": "You bet the flop and a tight opponent raises. Which question turns their action into a filter?",
        "scenario": {
          "board": [
            "Qh",
            "9c",
            "4s"
          ],
          "note": "You bet 20, they raise to 60"
        },
        "options": [
          {
            "id": "a",
            "label": "What is the single hand they hold?"
          },
          {
            "id": "b",
            "label": "Am I due to win a pot?"
          },
          {
            "id": "c",
            "label": "Which hands raise this size, against me?"
          }
        ],
        "answer": "c",
        "explain": "Each action is a filter: ask which hands in their range would make this exact action, at this size, against you.",
        "wrong": {
          "a": "Do not shrink a range to one hand. Filter the whole group.",
          "b": "Past results do not filter a range. Their action does."
        }
      }
    },
    "6": {
      "en": {
        "type": "multi",
        "prompt": "They bet the flop and again on the turn, and you have only seen them do that with top pair or better. Which hands stay in the range? Pick every one.",
        "scenario": {
          "board": [
            "Ks",
            "8h",
            "3d",
            "Tc"
          ],
          "note": "Range before the flop: 77+, AK, AQ, AJs, KQs"
        },
        "options": [
          {
            "id": "a",
            "label": "Pocket queens"
          },
          {
            "id": "b",
            "label": "Pocket kings"
          },
          {
            "id": "c",
            "label": "Suited king-queen"
          },
          {
            "id": "d",
            "label": "Ace-king"
          },
          {
            "id": "e",
            "label": "Pocket aces"
          },
          {
            "id": "f",
            "label": "Ace-queen"
          }
        ],
        "answer": [
          "b",
          "c",
          "d",
          "e"
        ],
        "explain": "Top pair or better leaves sets of kings and eights, aces, ace-king and suited king-queen: 27 combos. Middle pairs would more often check the turn.",
        "wrong": {
          "a": "Queens are below the king on board, so they are not top pair. They would more often check.",
          "f": "Ace-queen has no pair on this board, so it leaves the range."
        }
      }
    },
    "7": {
      "en": {
        "type": "choice",
        "prompt": "An opponent just calls your flop bet. Which hands does a call usually remove from their range?",
        "options": [
          {
            "id": "a",
            "label": "The strongest and the weakest"
          },
          {
            "id": "b",
            "label": "Nothing, a call says nothing"
          },
          {
            "id": "c",
            "label": "Only the strongest"
          },
          {
            "id": "d",
            "label": "Only the weakest"
          }
        ],
        "answer": "a",
        "explain": "A call usually removes the strongest hands, which would often raise, and the weakest, which would fold.",
        "wrong": {
          "b": "Every action is a filter, including a call.",
          "c": "The weakest hands fold, so they leave the range as well.",
          "d": "The strongest hands often raise, so a call removes many of them too."
        }
      }
    },
    "8": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: a habit you have actually seen from this player beats a general rule.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "t",
        "explain": "Use what you know about this player. A real observed habit is better evidence than a rule about players in general.",
        "wrong": {
          "f": "Specific evidence wins. What you have seen this player do is stronger than a general rule."
        }
      }
    },
    "9": {
      "en": {
        "type": "choice",
        "prompt": "You have watched a new opponent for only ten hands. How much should you remove from their range?",
        "options": [
          {
            "id": "a",
            "label": "More: trust the first impression"
          },
          {
            "id": "b",
            "label": "Narrow it to one hand"
          },
          {
            "id": "c",
            "label": "Less: the read is weak"
          }
        ],
        "answer": "c",
        "explain": "When a read is weak, remove less. Remove more only after you have watched the player many times.",
        "wrong": {
          "a": "Ten hands is a weak read. Remove less, not more.",
          "b": "Never shrink a range to one hand. Keep the whole group."
        }
      }
    },
    "10": {
      "en": {
        "type": "scenario",
        "prompt": "A tight player raises from early position with 88 combos (77+, AK, AQ, AJs, KQs). How many combos remain once this flop lands?",
        "scenario": {
          "board": [
            "Ks",
            "8h",
            "3d"
          ]
        },
        "options": [
          {
            "id": "a",
            "label": "72 combos"
          },
          {
            "id": "b",
            "label": "27 combos"
          },
          {
            "id": "c",
            "label": "77 combos"
          },
          {
            "id": "d",
            "label": "88 combos"
          }
        ],
        "answer": "c",
        "explain": "The board removes 3 combos of kings, 3 of eights, 4 of ace-king and 1 of suited king-queen: 88 - 11 = 77.",
        "wrong": {
          "a": "Too many removed. Kings and eights each lose 3, ace-king 4 and suited king-queen 1.",
          "b": "That is after the flop and turn bets. Here only the flop cards have landed.",
          "d": "The flop cards are dead, so hands holding a king or an eight lose combos."
        }
      }
    }
  },
  "lesson-c2-b-2": {
    "0": {
      "en": {
        "type": "scenario",
        "prompt": "You hold an ace. How many combos of pocket aces can your opponent still hold?",
        "scenario": {
          "heroCards": [
            "As",
            "Qd"
          ],
          "board": [
            "7h",
            "4c",
            "2s"
          ]
        },
        "options": [
          {
            "id": "a",
            "label": "6 combos"
          },
          {
            "id": "b",
            "label": "3 combos"
          },
          {
            "id": "c",
            "label": "4 combos"
          },
          {
            "id": "d",
            "label": "1 combo"
          }
        ],
        "answer": "b",
        "explain": "Your ace of spades is a blocker. Only three aces remain, and three aces make 3 combos, not 6.",
        "wrong": {
          "a": "Six is the full count. Your ace removes every combo that needs it.",
          "c": "Three remaining aces pair up three ways.",
          "d": "That would need two aces gone. You hold only one."
        }
      }
    },
    "1": {
      "en": {
        "type": "choice",
        "prompt": "How many combos of pocket jacks are there before any cards are seen?",
        "options": [
          {
            "id": "a",
            "label": "4 combos"
          },
          {
            "id": "b",
            "label": "16 combos"
          },
          {
            "id": "c",
            "label": "6 combos"
          },
          {
            "id": "d",
            "label": "12 combos"
          }
        ],
        "answer": "c",
        "explain": "A pocket pair picks 2 of the 4 suits, which can be done 6 ways. A suited hand has 4 combos, one per suit.",
        "wrong": {
          "a": "That is a suited hand. A pair has 6.",
          "b": "That is suited plus offsuit together for a non-pair.",
          "d": "That is an offsuit hand. A pair has 6."
        }
      }
    },
    "2": {
      "en": {
        "type": "choice",
        "prompt": "How many combos of king-queen offsuit are there?",
        "options": [
          {
            "id": "a",
            "label": "12 combos"
          },
          {
            "id": "b",
            "label": "6 combos"
          },
          {
            "id": "c",
            "label": "16 combos"
          },
          {
            "id": "d",
            "label": "4 combos"
          }
        ],
        "answer": "a",
        "explain": "4 kings times 4 queens is 16, minus the 4 suited combos, leaves 12 offsuit. All king-queen together is 16.",
        "wrong": {
          "b": "That is the count for a pocket pair.",
          "c": "That counts suited and offsuit together.",
          "d": "That is king-queen suited only."
        }
      }
    },
    "3": {
      "en": {
        "type": "scenario",
        "prompt": "You hold A♥ K♦. How many combos of ace-king are left for your opponent?",
        "scenario": {
          "heroCards": [
            "Ah",
            "Kd"
          ]
        },
        "options": [
          {
            "id": "a",
            "label": "9 combos"
          },
          {
            "id": "b",
            "label": "12 combos"
          },
          {
            "id": "c",
            "label": "16 combos"
          },
          {
            "id": "d",
            "label": "6 combos"
          }
        ],
        "answer": "a",
        "explain": "Three aces and three kings are left, and each ace pairs with each king: 3 x 3 = 9 combos, down from 16.",
        "wrong": {
          "b": "12 is the count when you hold only an ace. Your king blocks too.",
          "c": "16 is the full count, with no cards seen.",
          "d": "Pair every remaining ace with every remaining king: 3 x 3 = 9."
        }
      }
    },
    "4": {
      "en": {
        "type": "choice",
        "prompt": "Your A♥ K♦ shrinks a range of aces, kings, queens and ace-king from 34 combos to 21. Which part now makes up a larger share of what is left?",
        "options": [
          {
            "id": "a",
            "label": "Pocket queens"
          },
          {
            "id": "b",
            "label": "Pocket aces"
          },
          {
            "id": "c",
            "label": "Pocket kings"
          },
          {
            "id": "d",
            "label": "Ace-king"
          }
        ],
        "answer": "a",
        "explain": "Queens keep all 6 combos while the rest shrink, so queens go from 6 of 34 combos to 6 of 21.",
        "wrong": {
          "b": "Your ace cut aces from 6 combos to 3.",
          "c": "Your king cut kings from 6 combos to 3.",
          "d": "Your ace and king cut ace-king from 16 combos to 9."
        }
      }
    },
    "5": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: a good blocker can turn a clear fold into a call by itself.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "f",
        "explain": "Blockers shift the odds only slightly. They help break close decisions but never turn a clear fold into a call.",
        "wrong": {
          "t": "Blockers are tie-breakers for close spots, never a reason on their own."
        }
      }
    },
    "6": {
      "en": {
        "type": "scenario",
        "prompt": "The river completes the heart flush and you consider a bluff. Which hand makes the better bluff?",
        "scenario": {
          "board": [
            "9h",
            "6h",
            "2h",
            "Kc",
            "4s"
          ],
          "pot": 50
        },
        "options": [
          {
            "id": "a",
            "label": "8♣ 7♦: no blocker",
            "cards": [
              "8c",
              "7d"
            ]
          },
          {
            "id": "b",
            "label": "J♦ T♠: no blocker",
            "cards": [
              "Jd",
              "Ts"
            ]
          },
          {
            "id": "c",
            "label": "A♥ Q♠: blocks the nut flush",
            "cards": [
              "Ah",
              "Qs"
            ]
          }
        ],
        "answer": "c",
        "explain": "Holding the ace of hearts blocks the nut flush, your opponent's strongest call, which makes a bluff a little better.",
        "wrong": {
          "a": "Holding no heart, you block none of their best calls.",
          "b": "This hand blocks none of the flushes that would call you."
        }
      }
    },
    "7": {
      "en": {
        "type": "scenario",
        "prompt": "You hold the third king and want a king to call your value bet. How does your king affect the bet?",
        "scenario": {
          "heroCards": [
            "Kh",
            "8c"
          ],
          "board": [
            "Kd",
            "Kc",
            "7h",
            "5s",
            "2d"
          ],
          "pot": 40
        },
        "options": [
          {
            "id": "a",
            "label": "No effect at all"
          },
          {
            "id": "b",
            "label": "A little better"
          },
          {
            "id": "c",
            "label": "A little worse: fewer kings can call"
          }
        ],
        "answer": "c",
        "explain": "With two kings on the board and the third in your hand, only one king is left for them, so your blocker makes the value bet a little worse.",
        "wrong": {
          "a": "Your king removes many of the king hands that would pay you.",
          "b": "Blocking the hands that would call you hurts a value bet."
        }
      }
    },
    "8": {
      "en": {
        "type": "scenario",
        "prompt": "Their range is aces, kings, queens and ace-king (34 combos). You hold A♥ Q♦. How many combos can they hold?",
        "scenario": {
          "heroCards": [
            "Ah",
            "Qd"
          ]
        },
        "options": [
          {
            "id": "a",
            "label": "34 combos"
          },
          {
            "id": "b",
            "label": "28 combos"
          },
          {
            "id": "c",
            "label": "24 combos"
          },
          {
            "id": "d",
            "label": "21 combos"
          }
        ],
        "answer": "c",
        "explain": "Aces drop to 3, kings stay 6, queens drop to 3 and ace-king drops to 3 x 4 = 12: 24 combos.",
        "wrong": {
          "a": "Your ace and queen are blockers and remove combos.",
          "b": "Recount: aces 3, kings 6, queens 3, ace-king 12.",
          "d": "That is the count when you hold ace-king, as on the page. Here you hold ace-queen."
        }
      }
    }
  },
  "lesson-c2-b-3": {
    "0": {
      "en": {
        "type": "choice",
        "prompt": "Which source of information is the most reliable at any table, live or online?",
        "options": [
          {
            "id": "a",
            "label": "Physical tells"
          },
          {
            "id": "b",
            "label": "What they say at the table"
          },
          {
            "id": "c",
            "label": "How fast they act"
          },
          {
            "id": "d",
            "label": "Betting patterns and sizes"
          }
        ],
        "answer": "d",
        "explain": "Betting patterns and sizes come with every hand. Physical tells and timing can add to them, but they are weaker and easy to misread.",
        "wrong": {
          "a": "Tells can help live, but they are weaker and easy to misread.",
          "b": "Talk can be friendly or a trick. Weigh it lightly.",
          "c": "Timing is a weak clue, often caused by pre-selected buttons."
        }
      }
    },
    "1": {
      "en": {
        "type": "multi",
        "prompt": "Which questions read a player through their betting? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "What did they show down, street by street?"
          },
          {
            "id": "b",
            "label": "Do they bet bigger with strong hands?"
          },
          {
            "id": "c",
            "label": "Do they wear sunglasses?"
          },
          {
            "id": "d",
            "label": "Do they raise draws or only call?"
          }
        ],
        "answer": [
          "a",
          "b",
          "d"
        ],
        "explain": "Every player shows their range through actions and sizes: whether size tracks strength, how they play draws, and what they showed down.",
        "wrong": {
          "c": "Looks are not betting patterns. Watch actions and sizes."
        }
      }
    },
    "2": {
      "en": {
        "type": "scenario",
        "prompt": "You have seen this player only call with draws. Now they raise your flop bet. What does their pattern suggest?",
        "scenario": {
          "heroCards": [
            "Qs",
            "Qd"
          ],
          "board": [
            "Jh",
            "9h",
            "4c"
          ],
          "note": "You bet 20 into 30, they raise to 60"
        },
        "options": [
          {
            "id": "a",
            "label": "A flush draw"
          },
          {
            "id": "b",
            "label": "A strong made hand, not a draw"
          },
          {
            "id": "c",
            "label": "Nothing: patterns do not matter"
          }
        ],
        "answer": "b",
        "explain": "A player who only calls with draws is raising with something else. Their raise leans toward a strong made hand.",
        "wrong": {
          "a": "This player calls with draws. A raise breaks that pattern.",
          "c": "Patterns are the most reliable information you have."
        }
      }
    },
    "3": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: a tell you saw in a film works the same on every player.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "f",
        "explain": "Many tells are unreliable. Look for changes from a player's own normal behavior, not general rules from films.",
        "wrong": {
          "t": "People act differently, and some act on purpose. Compare a player only with their own normal."
        }
      }
    },
    "4": {
      "en": {
        "type": "multi",
        "prompt": "Which live-table habits does the lesson recommend? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Believe what they say about their hand"
          },
          {
            "id": "b",
            "label": "Watch how they handle chips out of a hand"
          },
          {
            "id": "c",
            "label": "Weigh table talk lightly"
          },
          {
            "id": "d",
            "label": "Keep your own routine the same"
          }
        ],
        "answer": [
          "b",
          "c",
          "d"
        ],
        "explain": "Watch a player's normal behavior when they are not in the hand, weigh talk lightly, and keep your own routine the same.",
        "wrong": {
          "a": "Talk can be a trick. Their betting matters more."
        }
      }
    },
    "5": {
      "en": {
        "type": "choice",
        "prompt": "Online, an opponent checks instantly. How much should that timing count?",
        "options": [
          {
            "id": "a",
            "label": "A lot: instant means strong"
          },
          {
            "id": "b",
            "label": "A lot: instant means weak"
          },
          {
            "id": "c",
            "label": "Very little: buttons may be pre-selected"
          }
        ],
        "answer": "c",
        "explain": "A very fast check or call can come from pre-selected buttons, so treat timing as a weak clue.",
        "wrong": {
          "a": "Speed alone does not tell you strength online.",
          "b": "Pre-selected buttons make instant actions common for any hand."
        }
      }
    },
    "6": {
      "en": {
        "type": "choice",
        "prompt": "An opponent is playing eight tables at once. What should you expect?",
        "options": [
          {
            "id": "a",
            "label": "Long, telling pauses"
          },
          {
            "id": "b",
            "label": "A simpler, more standard strategy"
          },
          {
            "id": "c",
            "label": "Wild, creative bluffs"
          }
        ],
        "answer": "b",
        "explain": "Players who play many tables at once tend to play a simpler, more standard strategy.",
        "wrong": {
          "a": "With many tables, pauses often mean another table needs attention.",
          "c": "Multi-tabling leaves little time for fancy lines."
        }
      }
    },
    "7": {
      "en": {
        "type": "scenario",
        "prompt": "For an hour this player bet small with draws and large with strong made hands. They click fast and bet large. What is the better read?",
        "scenario": {
          "board": [
            "Th",
            "9h",
            "7c",
            "2d"
          ],
          "pot": 40,
          "note": "Online, wet board"
        },
        "options": [
          {
            "id": "a",
            "label": "A draw, because they clicked fast"
          },
          {
            "id": "b",
            "label": "A strong made hand, by their sizing"
          },
          {
            "id": "c",
            "label": "A bluff, because the board is wet"
          }
        ],
        "answer": "b",
        "explain": "Their own sizing pattern is a better clue than how fast they clicked: large means a strong made hand for this player.",
        "wrong": {
          "a": "Speed is a weak clue. Their size pattern says strong made hand.",
          "c": "This player has bet small with draws, not large."
        }
      }
    }
  },
  "lesson-c2-b-4": {
    "0": {
      "en": {
        "type": "multi",
        "prompt": "Which three numbers describe most opponents? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "PFR"
          },
          {
            "id": "b",
            "label": "3-bet percentage"
          },
          {
            "id": "c",
            "label": "Hours played per week"
          },
          {
            "id": "d",
            "label": "VPIP"
          }
        ],
        "answer": [
          "a",
          "b",
          "d"
        ],
        "explain": "VPIP, PFR and 3-bet percentage together describe most players, once you have enough hands.",
        "wrong": {
          "c": "Useful to know, but not one of the three basic stats."
        }
      }
    },
    "1": {
      "en": {
        "type": "scenario",
        "prompt": "A player's stats read VPIP 40% and PFR 6%. What type of player is this?",
        "scenario": {
          "note": "VPIP 40%, PFR 6%, after 600 hands"
        },
        "options": [
          {
            "id": "a",
            "label": "Tight and aggressive"
          },
          {
            "id": "b",
            "label": "Loose and aggressive"
          },
          {
            "id": "c",
            "label": "Loose and passive"
          }
        ],
        "answer": "c",
        "explain": "A big gap between VPIP and PFR means they call far more than they raise: a loose, passive player.",
        "wrong": {
          "a": "Tight aggressive players have a low VPIP close to their PFR, such as 22 and 18.",
          "b": "Aggressive players raise most hands they play. This player raises only 6%."
        }
      }
    },
    "2": {
      "en": {
        "type": "choice",
        "prompt": "You post the big blind, everyone folds and you win the blinds. Does this hand count toward your VPIP?",
        "options": [
          {
            "id": "a",
            "label": "Yes, you put money in"
          },
          {
            "id": "b",
            "label": "No, a blind is not a choice"
          },
          {
            "id": "c",
            "label": "Yes, because you won"
          }
        ],
        "answer": "b",
        "explain": "VPIP counts hands where you choose to put money in before the flop. Posting a blind does not count.",
        "wrong": {
          "a": "The blind is forced. VPIP counts only money you chose to add.",
          "c": "Winning does not matter to VPIP."
        }
      }
    },
    "3": {
      "en": {
        "type": "choice",
        "prompt": "What does 3-bet percentage measure?",
        "options": [
          {
            "id": "a",
            "label": "How often they raise first"
          },
          {
            "id": "b",
            "label": "How often they put money in preflop"
          },
          {
            "id": "c",
            "label": "How often they bet three streets"
          },
          {
            "id": "d",
            "label": "How often they re-raise preflop"
          }
        ],
        "answer": "d",
        "explain": "3-bet percentage is how often a player re-raises before the flop when they have the chance.",
        "wrong": {
          "a": "That is PFR.",
          "b": "That is VPIP.",
          "c": "It is a preflop stat, not a postflop one."
        }
      }
    },
    "4": {
      "en": {
        "type": "choice",
        "prompt": "Why does a 3-bet percentage need many more hands than VPIP before you can trust it?",
        "options": [
          {
            "id": "a",
            "label": "A player can re-raise only after someone raises first"
          },
          {
            "id": "b",
            "label": "3-bets matter less than VPIP"
          },
          {
            "id": "c",
            "label": "VPIP counts the blinds a player posts"
          },
          {
            "id": "d",
            "label": "Sites hide 3-bets for the first hands"
          }
        ],
        "answer": "a",
        "explain": "Every hand is a chance for VPIP, but a chance to 3-bet comes only when someone raises first, so the 3-bet count grows slowly.",
        "wrong": {
          "b": "It is one of the three basic stats. It just needs more chances to settle.",
          "c": "Posting a blind does not count toward VPIP.",
          "d": "The number is shown. It is just built from few chances."
        }
      }
    },
    "5": {
      "en": {
        "type": "multi",
        "prompt": "Which notes will stay true and useful? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Lucky"
          },
          {
            "id": "b",
            "label": "Called 3 streets with second pair, BTN vs BB"
          },
          {
            "id": "c",
            "label": "Raised turn with flush draw, gave up river"
          },
          {
            "id": "d",
            "label": "Bad player"
          }
        ],
        "answer": [
          "b",
          "c"
        ],
        "explain": "A good note records what happened, where and at what size, so you can check it later.",
        "wrong": {
          "a": "Luck tells you nothing about how they play.",
          "d": "It does not say what they did or what to do."
        }
      }
    },
    "6": {
      "en": {
        "type": "choice",
        "prompt": "One site bans on-screen statistics, another allows them. What do you do?",
        "options": [
          {
            "id": "a",
            "label": "Never take notes anywhere"
          },
          {
            "id": "b",
            "label": "Follow each site's own rules"
          },
          {
            "id": "c",
            "label": "Use the tools everywhere"
          }
        ],
        "answer": "b",
        "explain": "Rules differ between sites. Follow each site's rules, and write plain notes where tools are not allowed.",
        "wrong": {
          "a": "Short, factual notes are fine where tools are banned.",
          "c": "Some sites ban them. Breaking site rules is not an option."
        }
      }
    },
    "7": {
      "en": {
        "type": "choice",
        "prompt": "A player shows VPIP 30% after 50 hands. Where could their real VPIP reasonably be?",
        "options": [
          {
            "id": "a",
            "label": "Exactly 30%"
          },
          {
            "id": "b",
            "label": "About 17.3% to 42.7%"
          },
          {
            "id": "c",
            "label": "About 26% to 34%"
          }
        ],
        "answer": "b",
        "explain": "After 50 hands the real figure could easily be 12.7 points higher or lower: about 17.3% to 42.7%. After 500 hands the margin is about 4 points.",
        "wrong": {
          "a": "50 hands is far too few to trust the number as it stands.",
          "c": "That margin of about 4 points needs about 500 hands."
        }
      }
    }
  },
  "lesson-c2-b-5": {
    "0": {
      "en": {
        "type": "choice",
        "prompt": "Where should you make your biggest adjustments?",
        "options": [
          {
            "id": "a",
            "label": "Against the best regular"
          },
          {
            "id": "b",
            "label": "Against players making the biggest mistakes"
          },
          {
            "id": "c",
            "label": "Against whoever beat you last"
          }
        ],
        "answer": "b",
        "explain": "Make your biggest adjustments against the players who make the biggest mistakes, usually recreational players.",
        "wrong": {
          "a": "Your edge there is smaller. Big adjustments pay most against big mistakes.",
          "c": "That is revenge, not strategy."
        }
      }
    },
    "1": {
      "en": {
        "type": "scenario",
        "prompt": "Which player is most likely recreational?",
        "scenario": {
          "note": "Player 1: VPIP 48%, PFR 7%. Player 2: VPIP 21%, PFR 18%."
        },
        "options": [
          {
            "id": "a",
            "label": "Player 2"
          },
          {
            "id": "b",
            "label": "Neither, stats tell you nothing"
          },
          {
            "id": "c",
            "label": "Player 1"
          }
        ],
        "answer": "c",
        "explain": "Recreational players often show a high VPIP and a low PFR. Regulars keep VPIP and PFR close together.",
        "wrong": {
          "a": "VPIP and PFR close together is the regular pattern.",
          "b": "They are starting points to update with what you see."
        }
      }
    },
    "2": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: a regular's VPIP and PFR are usually close together.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "t",
        "explain": "Regulars raise more of the hands they play and fold weak hands, so the two numbers sit close together.",
        "wrong": {
          "f": "Regulars raise most hands they play, so VPIP and PFR are close."
        }
      }
    },
    "3": {
      "en": {
        "type": "scenario",
        "prompt": "A recreational player who calls too much checks to you on the river. What is your play?",
        "scenario": {
          "heroCards": [
            "Ah",
            "Kd"
          ],
          "board": [
            "Ks",
            "9c",
            "5h",
            "3d",
            "2s"
          ],
          "pot": 60,
          "position": "BTN"
        },
        "options": [
          {
            "id": "a",
            "label": "Check behind to be safe"
          },
          {
            "id": "b",
            "label": "Bet a little bigger for value"
          },
          {
            "id": "c",
            "label": "Bet tiny so they call"
          }
        ],
        "answer": "b",
        "explain": "Their mistakes are mostly about calling, so value bet more often and a little bigger with good hands. They pay off too often.",
        "wrong": {
          "a": "Top pair, top kicker against a calling station is a clear value bet.",
          "c": "They call too much anyway. A bigger bet earns more."
        }
      }
    },
    "4": {
      "en": {
        "type": "scenario",
        "prompt": "A recreational player limps in front of you. What is your best play?",
        "scenario": {
          "position": "BTN",
          "heroCards": [
            "Ad",
            "Jc"
          ],
          "pot": 5,
          "toCall": 2
        },
        "options": [
          {
            "id": "a",
            "label": "Limp behind"
          },
          {
            "id": "b",
            "label": "Raise to isolate the limper"
          },
          {
            "id": "c",
            "label": "Fold"
          }
        ],
        "answer": "b",
        "explain": "Raise to isolate them when they limp, so you play them alone with position.",
        "wrong": {
          "a": "Limping invites the blinds in and gives up the initiative.",
          "c": "Ace-jack on the button is a strong hand against a loose limper."
        }
      }
    },
    "5": {
      "en": {
        "type": "multi",
        "prompt": "How should you play against regulars? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Avoid re-raise wars for pride"
          },
          {
            "id": "b",
            "label": "Expect them to defend blinds"
          },
          {
            "id": "c",
            "label": "Use fancy lines to outthink them"
          },
          {
            "id": "d",
            "label": "Use a simple, solid plan"
          }
        ],
        "answer": [
          "a",
          "b",
          "d"
        ],
        "explain": "Regulars adjust to you, so a simple, solid plan loses less, and your edge is smaller than against recreational players.",
        "wrong": {
          "c": "They adjust to you. A fancy plan loses more."
        }
      }
    },
    "6": {
      "en": {
        "type": "scenario",
        "prompt": "Your notes say this regular folds too often to raises on the turn. What adjustment fits?",
        "scenario": {
          "heroCards": [
            "8s",
            "7s"
          ],
          "board": [
            "Kh",
            "6s",
            "2c",
            "Jd"
          ],
          "pot": 30,
          "toCall": 15
        },
        "options": [
          {
            "id": "a",
            "label": "Ignore the note"
          },
          {
            "id": "b",
            "label": "Raise the turn more often"
          },
          {
            "id": "c",
            "label": "Never raise them on the turn"
          }
        ],
        "answer": "b",
        "explain": "Look for regulars' habits too. A player who folds too often to turn raises gives you more profitable turn raises.",
        "wrong": {
          "a": "A habit you have seen beats a general rule.",
          "c": "Their habit of folding makes turn raises more profitable, not less."
        }
      }
    },
    "7": {
      "en": {
        "type": "choice",
        "prompt": "A solid regular is in the same spot where you would isolate a recreational player. How do you play?",
        "options": [
          {
            "id": "a",
            "label": "Exactly as against the recreational"
          },
          {
            "id": "b",
            "label": "Closer to standard Course 1 strategy"
          },
          {
            "id": "c",
            "label": "Bluff much more"
          }
        ],
        "answer": "b",
        "explain": "Against a solid regular you play closer to the standard strategy from Course 1, because their mistakes are smaller.",
        "wrong": {
          "a": "Value-heavy adjustments target heavy callers, not solid regulars.",
          "c": "Regulars notice and adjust. A solid plan loses less."
        }
      }
    }
  },
  "lesson-c2-c-1": {
    "0": {
      "en": {
        "type": "order",
        "prompt": "Put the tournament stages in the order you meet them.",
        "options": [
          {
            "id": "a",
            "label": "Middle: antes, 20 to 40 big blinds"
          },
          {
            "id": "b",
            "label": "Short: below about 15, all in or fold"
          },
          {
            "id": "c",
            "label": "Deep: 100 big blinds or more"
          }
        ],
        "answer": [
          "c",
          "a",
          "b"
        ],
        "explain": "Your chips stay the same while blinds rise, so your stack in big blinds falls from deep, to middle, to short."
      }
    },
    "1": {
      "en": {
        "type": "choice",
        "prompt": "Your stack stays at 20,000 chips while the blinds rise from 100/200 to 1,000/2,000. What happens to your stack in big blinds?",
        "options": [
          {
            "id": "a",
            "label": "It falls from 100 to 10 big blinds"
          },
          {
            "id": "b",
            "label": "It stays at 100 big blinds"
          },
          {
            "id": "c",
            "label": "It falls from 100 to 20 big blinds"
          },
          {
            "id": "d",
            "label": "It rises, because the pots get bigger"
          }
        ],
        "answer": "a",
        "explain": "20,000 / 200 = 100 big blinds, but 20,000 / 2,000 = 10. The same chips are worth fewer big blinds, and your M falls too.",
        "wrong": {
          "b": "Big blinds depend on the size of the big blind, and it went up.",
          "c": "Divide by the new big blind: 20,000 / 2,000 = 10.",
          "d": "Your chips stay the same while the blinds grow, so your stack shrinks in big blinds."
        }
      }
    },
    "2": {
      "en": {
        "type": "scenario",
        "prompt": "Early level, 100/200. Everyone has about 120 big blinds. A player opens to 500 and it folds to you on the button. What is your play?",
        "scenario": {
          "position": "BTN",
          "heroCards": [
            "7s",
            "6s"
          ],
          "pot": 800,
          "toCall": 500,
          "stack": 24000
        },
        "options": [
          {
            "id": "a",
            "label": "Move all in"
          },
          {
            "id": "b",
            "label": "Fold: too weak to play"
          },
          {
            "id": "c",
            "label": "Call in position"
          }
        ],
        "answer": "c",
        "explain": "With 100 big blinds or more, play much like a cash game: suited connectors in position can win a big pot when they hit.",
        "wrong": {
          "a": "Risking 120 big blinds with a speculative hand throws away the deep-stack edge.",
          "b": "Deep and in position, suited connectors are playable because a big hand can win a big pot."
        }
      }
    },
    "3": {
      "en": {
        "type": "scenario",
        "prompt": "Early level, 100 big blinds deep. A tight player moves all in on the turn. You have one pair. What is your play?",
        "scenario": {
          "position": "BTN",
          "heroCards": [
            "Ad",
            "Qc"
          ],
          "board": [
            "Qh",
            "9s",
            "5c",
            "8d"
          ],
          "pot": 3000,
          "toCall": 18500,
          "stack": 18500
        },
        "options": [
          {
            "id": "a",
            "label": "Call, you cannot fold top pair"
          },
          {
            "id": "b",
            "label": "Fold and stay in the tournament"
          },
          {
            "id": "c",
            "label": "Call, top pair is good enough"
          }
        ],
        "answer": "b",
        "explain": "Avoid risking your whole stack early with one pair. Busting early with a marginal hand ends your tournament, while patience keeps you in.",
        "wrong": {
          "a": "One pair is a marginal hand for your whole stack this early.",
          "c": "A tight player rarely puts 100 big blinds in with a hand that loses to top pair."
        }
      }
    },
    "4": {
      "en": {
        "type": "choice",
        "prompt": "Antes have started. How should your opening from the cutoff and button change?",
        "options": [
          {
            "id": "a",
            "label": "Stop opening and only limp"
          },
          {
            "id": "b",
            "label": "Open tighter"
          },
          {
            "id": "c",
            "label": "Open a little wider"
          }
        ],
        "answer": "c",
        "explain": "Antes put more money in the middle before anyone acts, so raising first from late seats wins more. Open a little wider.",
        "wrong": {
          "a": "Limping gives up the chance to win the antes and blinds right away.",
          "b": "More dead money makes steals worth more, not less."
        }
      }
    },
    "5": {
      "en": {
        "type": "multi",
        "prompt": "Middle stage with antes. Which statements are true? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Frequent openers can get shoved on"
          },
          {
            "id": "b",
            "label": "20 to 40 big blind stacks can re-raise all in"
          },
          {
            "id": "c",
            "label": "Fold more speculative hands"
          },
          {
            "id": "d",
            "label": "Play more small pairs to set-mine"
          }
        ],
        "answer": [
          "a",
          "b",
          "c"
        ],
        "explain": "Players with 20 to 40 big blinds can re-raise all in against frequent openers, and you fold more speculative hands because you cannot wait for them.",
        "wrong": {
          "d": "With fewer big blinds you can no longer wait for them to pay off."
        }
      }
    },
    "6": {
      "en": {
        "type": "scenario",
        "prompt": "You have 12 big blinds and it folds to you in the cutoff. What is your play?",
        "scenario": {
          "position": "CO",
          "heroCards": [
            "Ad",
            "9c"
          ],
          "pot": 2500,
          "stack": 12000,
          "note": "Blinds 500/1,000, big blind ante 1,000"
        },
        "options": [
          {
            "id": "a",
            "label": "Raise small, fold if shoved on"
          },
          {
            "id": "b",
            "label": "Limp and see a flop"
          },
          {
            "id": "c",
            "label": "Move all in"
          }
        ],
        "answer": "c",
        "explain": "Below about 15 big blinds, most decisions become all in or fold. A small raise then a fold wastes chips you need.",
        "wrong": {
          "a": "A small raise then a fold wastes chips you need at 12 big blinds.",
          "b": "Short stacks need fold equity. Limping gives it away."
        }
      }
    },
    "7": {
      "en": {
        "type": "choice",
        "prompt": "You hold 24,000 at 1,000/2,000 with a 2,000 big blind ante. How many big blinds is that, and what is your M?",
        "options": [
          {
            "id": "a",
            "label": "24 big blinds, M of 4.8"
          },
          {
            "id": "b",
            "label": "12 big blinds, M of 8"
          },
          {
            "id": "c",
            "label": "15 big blinds, M of 6"
          },
          {
            "id": "d",
            "label": "12 big blinds, M of 4.8"
          }
        ],
        "answer": "d",
        "explain": "24,000 / 2,000 = 12 big blinds. M is your stack divided by the blinds and antes: 24,000 / 5,000 = 4.8.",
        "wrong": {
          "a": "The big blind is 2,000, so 24,000 is 12 big blinds.",
          "b": "M counts the ante too: 1,000 + 2,000 + 2,000 = 5,000 per orbit.",
          "c": "That is the 30,000 stack from the page."
        }
      }
    }
  },
  "lesson-c2-c-2": {
    "0": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: at a final table, chips you could lose are worth more than chips you could win.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "t",
        "explain": "Prize money is paid by finishing place, so busting costs more than doubling up gains. ICM turns that into how often you must win to call.",
        "wrong": {
          "f": "Losing ends your climb up the pay ladder, so lost chips weigh more than won chips."
        }
      }
    },
    "1": {
      "en": {
        "type": "choice",
        "prompt": "What does ICM, the Independent Chip Model, do?",
        "options": [
          {
            "id": "a",
            "label": "Counts your outs on the flop"
          },
          {
            "id": "b",
            "label": "Turns stacks into prize-pool shares"
          },
          {
            "id": "c",
            "label": "Sets the blind levels"
          }
        ],
        "answer": "b",
        "explain": "ICM turns every stack into a share of the prize pool, which matters most at a final table where each place pays more.",
        "wrong": {
          "a": "That is equity from outs, not ICM.",
          "c": "Blinds come from the structure sheet, not ICM."
        }
      }
    },
    "2": {
      "en": {
        "type": "scenario",
        "prompt": "Payouts 35/25/18/12/10%. Stacks 40,000, 25,000, 20,000, 10,000 and 5,000. What share of the prize money is the leader's 40% of the chips worth?",
        "scenario": {
          "note": "Five players left, all five places paid"
        },
        "options": [
          {
            "id": "a",
            "label": "About 26.2%"
          },
          {
            "id": "b",
            "label": "40%"
          },
          {
            "id": "c",
            "label": "35%"
          },
          {
            "id": "d",
            "label": "About 13.5%"
          }
        ],
        "answer": "a",
        "explain": "The leader holds 40% of the chips but only about 26.2% of the prize money, while the 5% short stack holds about 13.5%, because fifth place is already paid.",
        "wrong": {
          "b": "Chips are not money at a final table. ICM shrinks the leader's share.",
          "c": "First place pays 35%, but the leader is not certain to win it.",
          "d": "That is the short stack's share."
        }
      }
    },
    "3": {
      "en": {
        "type": "choice",
        "prompt": "You hold 25,000. Which all in can end your tournament if you call and lose?",
        "options": [
          {
            "id": "a",
            "label": "The 40,000 chip leader’s"
          },
          {
            "id": "b",
            "label": "The 5,000 short stack’s"
          },
          {
            "id": "c",
            "label": "Both of them"
          },
          {
            "id": "d",
            "label": "Neither of them"
          }
        ],
        "answer": "a",
        "explain": "The leader covers you, so losing busts you in fifth. Losing to the 5,000 stack still leaves you 20,000, which is why that call needs about 51.7% and the leader’s about 69.7%.",
        "wrong": {
          "b": "They can win only 5,000 from you. You would still have 20,000.",
          "c": "Only a stack that covers you can bust you.",
          "d": "The 40,000 stack covers your 25,000, so losing that call ends your tournament."
        }
      }
    },
    "4": {
      "en": {
        "type": "scenario",
        "prompt": "Final table. A bigger stack that covers you moves all in. You hold a good but not great hand. What is the rule?",
        "scenario": {
          "heroCards": [
            "Ks",
            "Qd"
          ],
          "note": "The all-in stack covers you; the next pay jump is large"
        },
        "options": [
          {
            "id": "a",
            "label": "Call: chips are chips"
          },
          {
            "id": "b",
            "label": "Fold: call only with the strongest"
          },
          {
            "id": "c",
            "label": "Call: king-queen is ahead often"
          }
        ],
        "answer": "b",
        "explain": "When a bigger stack can bust you, call all in only with your strongest hands. When you cover a player, you can call more widely.",
        "wrong": {
          "a": "At a final table chips are not money. Busting costs a pay jump.",
          "c": "Being ahead sometimes is not enough when losing ends your tournament."
        }
      }
    },
    "5": {
      "en": {
        "type": "multi",
        "prompt": "Which final-table plans fit each stack? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Short stack: wait for aces no matter what"
          },
          {
            "id": "b",
            "label": "Short stack: move in before you are forced"
          },
          {
            "id": "c",
            "label": "Leader: raise often against medium stacks"
          },
          {
            "id": "d",
            "label": "Medium stack: avoid busting to the leader"
          }
        ],
        "answer": [
          "b",
          "c",
          "d"
        ],
        "explain": "The leader pressures medium stacks who must avoid busting, and short stacks pick their spots before the blinds force them.",
        "wrong": {
          "a": "Blinds shrink you while you wait. Pick spots first."
        }
      }
    },
    "6": {
      "en": {
        "type": "choice",
        "prompt": "You are second in chips with five left. Which all in can you call with the widest range?",
        "options": [
          {
            "id": "a",
            "label": "Both need the same equity"
          },
          {
            "id": "b",
            "label": "The chip leader's all in"
          },
          {
            "id": "c",
            "label": "The shortest stack's all in"
          }
        ],
        "answer": "c",
        "explain": "Calling the chip leader needs about 69.7%, but calling the shortest stack needs only about 51.7%, because losing to them does not bust you.",
        "wrong": {
          "a": "Who covers whom changes the price a lot: 69.7% versus 51.7%.",
          "b": "The leader covers you, so calling needs about 69.7%."
        }
      }
    }
  },
  "lesson-c2-c-3": {
    "0": {
      "en": {
        "type": "multi",
        "prompt": "Which statements about satellites and bounties are true? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Satellite chip leaders win a bigger seat"
          },
          {
            "id": "b",
            "label": "Extra chips stop mattering once a seat is sure"
          },
          {
            "id": "c",
            "label": "Bounties make covered calls cheaper"
          },
          {
            "id": "d",
            "label": "Satellites pay equal seats"
          }
        ],
        "answer": [
          "b",
          "c",
          "d"
        ],
        "explain": "A satellite pays equal seats, so extra chips stop mattering once a seat is sure. A bounty pays for each knockout, so calls get cheaper.",
        "wrong": {
          "a": "Every seat is the same prize."
        }
      }
    },
    "1": {
      "en": {
        "type": "choice",
        "prompt": "In a satellite with ten equal seats, what does the chip leader win compared with the player who takes the tenth seat?",
        "options": [
          {
            "id": "a",
            "label": "The same seat"
          },
          {
            "id": "b",
            "label": "A bigger prize, because chips decide it"
          },
          {
            "id": "c",
            "label": "Two seats"
          },
          {
            "id": "d",
            "label": "Cash instead of a seat"
          }
        ],
        "answer": "a",
        "explain": "Everyone who wins a seat gets the same prize, no matter how many chips they finish with. That is why extra chips stop mattering once a seat is nearly sure.",
        "wrong": {
          "b": "In a satellite every winner gets the same seat.",
          "c": "Each winner gets one seat into the bigger event.",
          "d": "The prize is an entry into a bigger event, called a seat."
        }
      }
    },
    "2": {
      "en": {
        "type": "scenario",
        "prompt": "Satellite, one player from the seats. You are a big stack almost sure of a seat. A medium stack moves all in on you. What is your play?",
        "scenario": {
          "heroCards": [
            "As",
            "Kh"
          ],
          "toCall": 9000,
          "stack": 30000,
          "note": "Every seat is the same prize"
        },
        "options": [
          {
            "id": "a",
            "label": "Call: ace-king is a strong hand"
          },
          {
            "id": "b",
            "label": "Re-raise to bust them"
          },
          {
            "id": "c",
            "label": "Fold and lock up the seat"
          }
        ],
        "answer": "c",
        "explain": "Once your stack is very likely to win a seat, more chips add almost nothing and losing chips can cost you the seat. A big stack can fold into a seat.",
        "wrong": {
          "a": "Winning chips adds nothing here, and losing could cost the seat.",
          "b": "Busting them gains you nothing you do not already have."
        }
      }
    },
    "3": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: some satellites also pay cash for the place just outside the seats.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "t",
        "explain": "Check the payout first. A cash prize for the place outside the seats changes how much that spot is worth.",
        "wrong": {
          "f": "Some do, which is why you read the payout before you play."
        }
      }
    },
    "4": {
      "en": {
        "type": "choice",
        "prompt": "In a bounty tournament, who collects a player’s bounty?",
        "options": [
          {
            "id": "a",
            "label": "Whoever knocks that player out"
          },
          {
            "id": "b",
            "label": "The winner of the tournament"
          },
          {
            "id": "c",
            "label": "Everyone left, in equal shares"
          },
          {
            "id": "d",
            "label": "The house"
          }
        ],
        "answer": "a",
        "explain": "Part of each entry is a bounty on that player, and whoever knocks them out collects it. In progressive versions, part of it is added to your own bounty.",
        "wrong": {
          "b": "The bounty is paid at the knockout, not at the end.",
          "c": "It goes to one player: the one who knocks them out.",
          "d": "The bounty comes from the entries and goes to the players."
        }
      }
    },
    "5": {
      "en": {
        "type": "scenario",
        "prompt": "Bounty tournament. A player you cover moves all in. Compared with a regular event, how much equity do you need to call?",
        "scenario": {
          "heroCards": [
            "Ac",
            "8d"
          ],
          "note": "You cover them; a bounty is paid for the knockout"
        },
        "options": [
          {
            "id": "a",
            "label": "The same, bounties do not matter"
          },
          {
            "id": "b",
            "label": "More, bounties make calls risky"
          },
          {
            "id": "c",
            "label": "Less, the bounty adds to the prize"
          }
        ],
        "answer": "c",
        "explain": "A bounty is extra prize for winning the pot, so it lowers the share of the time you need to win a call against a player you cover.",
        "wrong": {
          "a": "The bounty is part of what you win, so it changes the math.",
          "b": "The bounty is extra reward for winning, so the price drops."
        }
      }
    },
    "6": {
      "en": {
        "type": "multi",
        "prompt": "What should you read on the structure sheet before you register? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "How bounties work"
          },
          {
            "id": "b",
            "label": "Who has registered so far"
          },
          {
            "id": "c",
            "label": "The payout table"
          },
          {
            "id": "d",
            "label": "The prize"
          }
        ],
        "answer": [
          "a",
          "c",
          "d"
        ],
        "explain": "Read the prize, the payout table and how bounties work before you register, and make sure you have time for both events in a satellite.",
        "wrong": {
          "b": "Nice to know, but the structure sheet is about prize, payouts and bounties."
        }
      }
    },
    "7": {
      "en": {
        "type": "choice",
        "prompt": "Which format rewards calling all ins from stacks you cover?",
        "options": [
          {
            "id": "a",
            "label": "Bounty events"
          },
          {
            "id": "b",
            "label": "Satellites near the bubble"
          },
          {
            "id": "c",
            "label": "Regular events"
          }
        ],
        "answer": "a",
        "explain": "Bounty events reward calling stacks you cover. Regular events reward survival and pay jumps more.",
        "wrong": {
          "b": "Near the bubble, satellites reward folding into a seat.",
          "c": "Regular events reward survival and pay jumps more."
        }
      }
    },
    "8": {
      "en": {
        "type": "scenario",
        "prompt": "Eleven left, ten equal seats. One player has only 2,000 chips. A 25,000 stack puts you all in. What do you do?",
        "scenario": {
          "heroCards": [
            "Ah",
            "Ad"
          ],
          "toCall": 20000,
          "stack": 20000,
          "note": "Satellite: 10 equal seats, 11 players left"
        },
        "options": [
          {
            "id": "a",
            "label": "Call, aces are the best hand"
          },
          {
            "id": "b",
            "label": "Fold, even with aces"
          },
          {
            "id": "c",
            "label": "Call, you might win a bigger seat"
          }
        ],
        "answer": "b",
        "explain": "You need about 99.5% to call, because the 2,000 stack is almost sure to bust first. You fold even pocket aces.",
        "wrong": {
          "a": "No starting hand wins anywhere near 99.5% of the time, not even pocket aces.",
          "c": "Every seat is the same prize. Folding nearly guarantees yours."
        }
      }
    }
  },
  "lesson-c2-c-4": {
    "0": {
      "en": {
        "type": "multi",
        "prompt": "Which describe a good Pot-Limit Omaha starting hand? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "All four cards work together"
          },
          {
            "id": "b",
            "label": "It can make the nut flush with a suited ace"
          },
          {
            "id": "c",
            "label": "It can make the nuts"
          },
          {
            "id": "d",
            "label": "Three cards of one suit"
          }
        ],
        "answer": [
          "a",
          "b",
          "c"
        ],
        "explain": "You must use exactly two of your four cards, so good hands have all four cards working together and can make the best possible hand.",
        "wrong": {
          "d": "You can use only two, so the extra cards of that suit are wasted."
        }
      }
    },
    "1": {
      "en": {
        "type": "choice",
        "prompt": "In Omaha you hold A♠ K♠ Q♥ J♥. How do you build your five-card hand?",
        "options": [
          {
            "id": "a",
            "label": "Exactly two of these cards and three board cards"
          },
          {
            "id": "b",
            "label": "Any five of your nine cards, as in Hold’em"
          },
          {
            "id": "c",
            "label": "One of these cards and four board cards"
          },
          {
            "id": "d",
            "label": "All four of these cards and one board card"
          }
        ],
        "answer": "a",
        "explain": "Omaha always uses exactly two of your four hole cards and exactly three of the five board cards.",
        "wrong": {
          "b": "That is the Hold’em freedom. Omaha always uses exactly two hole cards.",
          "c": "You must use exactly two hole cards, never one.",
          "d": "You can never use more than two of your hole cards."
        }
      }
    },
    "2": {
      "en": {
        "type": "choice",
        "prompt": "At showdown in Omaha, how many different five-card hands can each player choose from?",
        "options": [
          {
            "id": "a",
            "label": "270,725 hands"
          },
          {
            "id": "b",
            "label": "10 hands"
          },
          {
            "id": "c",
            "label": "21 hands"
          },
          {
            "id": "d",
            "label": "60 hands"
          }
        ],
        "answer": "d",
        "explain": "You pick 2 of your 4 hole cards (6 ways) and 3 of the 5 board cards (10 ways): 6 x 10 = 60 hands.",
        "wrong": {
          "a": "That is the number of possible four-card starting hands.",
          "b": "That counts only the board choices. Multiply by 6 hole-card pairs.",
          "c": "That is Hold'em, where you pick any 5 of 7 cards."
        }
      }
    },
    "3": {
      "en": {
        "type": "choice",
        "prompt": "Which starting hand is high, connected and double-suited?",
        "options": [
          {
            "id": "a",
            "label": "K 8 8 3, one pair",
            "cards": [
              "Kd",
              "8c",
              "8d",
              "3s"
            ]
          },
          {
            "id": "b",
            "label": "T 9 6 2, scattered",
            "cards": [
              "Td",
              "9c",
              "6s",
              "2h"
            ]
          },
          {
            "id": "c",
            "label": "A K Q J, double-suited",
            "cards": [
              "As",
              "Ks",
              "Qh",
              "Jh"
            ]
          }
        ],
        "answer": "c",
        "explain": "A♠ K♠ Q♥ J♥ has two cards of each of two suits and four connected high cards, so all four cards help.",
        "wrong": {
          "a": "One pair with little else rarely makes the best hand.",
          "b": "Gaps and a dangling deuce make few straights."
        }
      }
    },
    "4": {
      "en": {
        "type": "scenario",
        "prompt": "Which hand can make the nut flush on this flop?",
        "scenario": {
          "board": [
            "Ks",
            "8s",
            "3d"
          ]
        },
        "options": [
          {
            "id": "a",
            "label": "Q♠ J♠ 9♥ 9♣",
            "cards": [
              "Qs",
              "Js",
              "9h",
              "9c"
            ]
          },
          {
            "id": "b",
            "label": "A♥ A♦ 6♣ 4♥",
            "cards": [
              "Ah",
              "Ad",
              "6c",
              "4h"
            ]
          },
          {
            "id": "c",
            "label": "A♠ 5♠ J♦ T♣",
            "cards": [
              "As",
              "5s",
              "Jd",
              "Tc"
            ]
          }
        ],
        "answer": "c",
        "explain": "An ace with a card of the same suit draws to the best possible flush. A lower flush often loses to a higher one in Omaha.",
        "wrong": {
          "a": "With the king of spades on the board, Q♠ J♠ makes a king-high flush, which loses to the ace-high flush.",
          "b": "No spades, so this hand cannot make a flush at all."
        }
      }
    },
    "5": {
      "en": {
        "type": "choice",
        "prompt": "Which starting hand blocks its own flush?",
        "options": [
          {
            "id": "a",
            "label": "K Q J T, double-suited",
            "cards": [
              "Ks",
              "Qs",
              "Jd",
              "Td"
            ]
          },
          {
            "id": "b",
            "label": "8 7 6 5, one suited pair",
            "cards": [
              "8c",
              "7c",
              "6d",
              "5s"
            ]
          },
          {
            "id": "c",
            "label": "A 9 6 3, all hearts",
            "cards": [
              "Ah",
              "9h",
              "6h",
              "3h"
            ]
          }
        ],
        "answer": "c",
        "explain": "With four cards of one suit you can only use two, so the extra cards of that suit are wasted and take away your own flush outs.",
        "wrong": {
          "a": "Two suits of two each give two flush chances.",
          "b": "Only two clubs, so nothing is wasted."
        }
      }
    },
    "6": {
      "en": {
        "type": "multi",
        "prompt": "Which of these hands look good but play badly? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "7 7 K 2: weak pair, unrelated",
            "cards": [
              "7c",
              "7s",
              "Kd",
              "2h"
            ]
          },
          {
            "id": "b",
            "label": "A Q K J, double-suited",
            "cards": [
              "Ad",
              "Qd",
              "Ks",
              "Js"
            ]
          },
          {
            "id": "c",
            "label": "J T 9 3: the 3 dangles",
            "cards": [
              "Jh",
              "Th",
              "9s",
              "3c"
            ]
          }
        ],
        "answer": [
          "a",
          "c"
        ],
        "explain": "A weak pair with unrelated cards and a hand with a dangler both waste part of the hand. Four connected, double-suited cards all work.",
        "wrong": {
          "b": "All four cards work together. This is a strong hand."
        }
      }
    },
    "7": {
      "en": {
        "type": "scenario",
        "prompt": "You flop the nut flush draw in Omaha. How many unseen cards are there, and how often does a heart come on the turn alone?",
        "scenario": {
          "heroCards": [
            "Ah",
            "Qh",
            "Tc",
            "9d"
          ],
          "board": [
            "Kh",
            "7h",
            "2s"
          ]
        },
        "options": [
          {
            "id": "a",
            "label": "45 unseen, 20%"
          },
          {
            "id": "b",
            "label": "48 unseen, 18.8%"
          },
          {
            "id": "c",
            "label": "47 unseen, 19.1%"
          },
          {
            "id": "d",
            "label": "45 unseen, 36.4%"
          }
        ],
        "answer": "a",
        "explain": "You hold four cards, so 52 - 4 - 3 = 45 are unseen. 9 outs / 45 = 20% on the turn, and about 36.4% by the river.",
        "wrong": {
          "b": "Count your four cards and the three board cards: 45 remain.",
          "c": "That is Hold'em. In Omaha you hold four cards, so 45 are unseen.",
          "d": "36.4% is by the river. The turn alone is 9 / 45 = 20%."
        }
      }
    },
    "8": {
      "en": {
        "type": "choice",
        "prompt": "Compared with Hold'em, how many hands should you play in Pot-Limit Omaha?",
        "options": [
          {
            "id": "a",
            "label": "More, four cards are all playable"
          },
          {
            "id": "b",
            "label": "The same as Hold'em"
          },
          {
            "id": "c",
            "label": "Fewer, aiming for the nuts"
          }
        ],
        "answer": "c",
        "explain": "Strong hands are common, so play fewer hands than in Hold'em and prefer hands that can make the nut straight or nut flush.",
        "wrong": {
          "a": "Strong hands are common, so weak holdings lose big pots.",
          "b": "Omaha rewards nut hands far more. Tighten up."
        }
      }
    },
    "9": {
      "en": {
        "type": "choice",
        "prompt": "Which starting hand will make the best hand most often?",
        "options": [
          {
            "id": "a",
            "label": "K 7 7 2, a pair and little else",
            "cards": [
              "Kd",
              "7h",
              "7d",
              "2c"
            ]
          },
          {
            "id": "b",
            "label": "A 6 5 K, no suits match",
            "cards": [
              "Ah",
              "6d",
              "5c",
              "Kc"
            ]
          },
          {
            "id": "c",
            "label": "Q J T 9, double-suited",
            "cards": [
              "Qs",
              "Jc",
              "Ts",
              "9c"
            ]
          }
        ],
        "answer": "c",
        "explain": "Q J T 9 double-suited is connected and has two flush chances, so every card helps. A pair with two unrelated cards rarely makes the best hand.",
        "wrong": {
          "a": "One weak pair with two unrelated cards rarely makes the nuts.",
          "b": "No two cards share a suit, and the A-K and 6-5 do not connect with each other."
        }
      }
    }
  },
  "lesson-c2-c-5": {
    "0": {
      "en": {
        "type": "choice",
        "prompt": "In a pot-limit game, what is the largest raise you can make?",
        "options": [
          {
            "id": "a",
            "label": "The pot after you call"
          },
          {
            "id": "b",
            "label": "The pot before you call"
          },
          {
            "id": "c",
            "label": "Your whole stack"
          },
          {
            "id": "d",
            "label": "Twice the last bet"
          }
        ],
        "answer": "a",
        "explain": "The largest raise is the size of the pot after you call: call first, then raise by the whole pot.",
        "wrong": {
          "b": "Your call counts too. Count the pot after you call.",
          "c": "That is no-limit. Pot-limit caps the raise.",
          "d": "That is a minimum-raise idea, not the pot-limit cap."
        }
      }
    },
    "1": {
      "en": {
        "type": "order",
        "prompt": "Put the steps for counting the largest pot-limit raise in order.",
        "options": [
          {
            "id": "a",
            "label": "Raise by the size of that new pot"
          },
          {
            "id": "b",
            "label": "Count the pot as it is now"
          },
          {
            "id": "c",
            "label": "Add the call you face to the pot"
          }
        ],
        "answer": [
          "b",
          "c",
          "a"
        ],
        "explain": "At 1/2, first in: the pot is 3, your call of 2 makes it 5, and you raise 5 more, a raise to 7."
      }
    },
    "2": {
      "en": {
        "type": "scenario",
        "prompt": "Flop, the pot is 30 and an opponent bets 10. What is the largest raise you can make?",
        "scenario": {
          "pot": 30,
          "toCall": 10,
          "note": "Pot-limit"
        },
        "options": [
          {
            "id": "a",
            "label": "To 70"
          },
          {
            "id": "b",
            "label": "To 50"
          },
          {
            "id": "c",
            "label": "To 60"
          },
          {
            "id": "d",
            "label": "To 40"
          }
        ],
        "answer": "c",
        "explain": "Your call of 10 makes the pot 30 + 10 + 10 = 50, so you can raise 50 more: a raise to 60.",
        "wrong": {
          "a": "Count again: 30 + 10 + 10 = 50, then 10 + 50 = 60.",
          "b": "50 is the pot after you call. The raise is to 10 + 50 = 60.",
          "d": "That raises only the pot before your call. Add your call first."
        }
      }
    },
    "3": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: in a live game you can say \"pot\" and ask the dealer to count it for you.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "t",
        "explain": "Live dealers will count the pot if you say \"pot\" and ask. Online, the pot button does it.",
        "wrong": {
          "f": "Dealers count it on request, and online the pot button does the same job."
        }
      }
    },
    "4": {
      "en": {
        "type": "scenario",
        "prompt": "A wrap is a straight draw that uses three or four of your cards around the board. Which hand has a wrap on this flop?",
        "scenario": {
          "board": [
            "9d",
            "6h",
            "2c"
          ]
        },
        "options": [
          {
            "id": "a",
            "label": "T♠ 8♣ 7♦ 5♠"
          },
          {
            "id": "b",
            "label": "A♠ A♣ K♦ Q♦"
          },
          {
            "id": "c",
            "label": "K♣ K♠ Q♥ Q♣"
          }
        ],
        "answer": "a",
        "explain": "The 10, 8, 7 and 5 all sit around the 9 and 6, so any 5, 7, 8 or 10 on the turn completes a straight.",
        "wrong": {
          "b": "Aces with a king and queen are far from the 9 and 6. They need two more cards for a straight.",
          "c": "Two pairs of high cards make no straight draw on this board."
        }
      }
    },
    "5": {
      "en": {
        "type": "scenario",
        "prompt": "You hold a big wrap in Omaha. How many cards make you a straight on the turn?",
        "scenario": {
          "heroCards": [
            "Qc",
            "Jd",
            "9s",
            "8h"
          ],
          "board": [
            "Th",
            "7c",
            "2s"
          ]
        },
        "options": [
          {
            "id": "a",
            "label": "8 cards"
          },
          {
            "id": "b",
            "label": "13 cards"
          },
          {
            "id": "c",
            "label": "9 cards"
          },
          {
            "id": "d",
            "label": "16 cards"
          }
        ],
        "answer": "b",
        "explain": "Any 6, 8, 9 or jack makes a straight. All 4 sixes are left, and 3 each of the eights, nines and jacks, because you hold one of each: 13 cards. 13 / 45 is about 28.9% on the turn.",
        "wrong": {
          "a": "That is an open-ended Hold'em count. Your four cards make many more.",
          "c": "That is a flush draw count. This is a straight wrap.",
          "d": "You hold a jack, an eight and a nine, so three of each remain, not four."
        }
      }
    },
    "6": {
      "en": {
        "type": "scenario",
        "prompt": "Turn, Omaha. You hold the nut flush draw with 9 outs. How often do you hit on the river?",
        "scenario": {
          "heroCards": [
            "Ad",
            "Kd",
            "Qc",
            "8h"
          ],
          "board": [
            "Td",
            "7d",
            "3s",
            "2c"
          ]
        },
        "options": [
          {
            "id": "a",
            "label": "About 19.6%"
          },
          {
            "id": "b",
            "label": "About 36.4%"
          },
          {
            "id": "c",
            "label": "About 20.5%"
          },
          {
            "id": "d",
            "label": "20%"
          }
        ],
        "answer": "c",
        "explain": "After the turn there are 44 unseen cards in Omaha, so 9 / 44 is about 20.5%. Compare it with the pot odds exactly as in Course 1.",
        "wrong": {
          "a": "That uses 46 unseen cards, the Hold'em turn count.",
          "b": "That is two cards to come from the flop.",
          "d": "That uses 45, the flop count. After the turn 44 cards are unseen."
        }
      }
    },
    "7": {
      "en": {
        "type": "multi",
        "prompt": "Which statements about big draws in PLO are true? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Stacks always go in on the flop"
          },
          {
            "id": "b",
            "label": "Betting and raising draws is common"
          },
          {
            "id": "c",
            "label": "Plan your turn cards before calling"
          },
          {
            "id": "d",
            "label": "Big draws can match a made hand's equity"
          }
        ],
        "answer": [
          "b",
          "c",
          "d"
        ],
        "explain": "Big draws often have as much equity as a made hand, so betting and raising them is common, and you plan your turn cards before calling the flop.",
        "wrong": {
          "a": "The pot-limit cap means stacks go in over several streets."
        }
      }
    },
    "8": {
      "en": {
        "type": "scenario",
        "prompt": "At 2/5 pot-limit with no one in yet, what is the largest first raise?",
        "scenario": {
          "pot": 7,
          "note": "Blinds 2 and 5, folded to you"
        },
        "options": [
          {
            "id": "a",
            "label": "To 15"
          },
          {
            "id": "b",
            "label": "To 7"
          },
          {
            "id": "c",
            "label": "To 12"
          },
          {
            "id": "d",
            "label": "To 17"
          }
        ],
        "answer": "d",
        "explain": "Call 5 first, making the pot 2 + 5 + 5 = 12, then raise 12 more: a raise to 17.",
        "wrong": {
          "a": "That treats pot as three big blinds. Count the small blind and your call.",
          "b": "That is the 1/2 answer from the page.",
          "c": "12 is the pot after your call. The raise goes 12 beyond the 5: to 17."
        }
      }
    }
  },
  "lesson-c2-d-1": {
    "0": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: tilt only means anger.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "f",
        "explain": "Tilt is any emotion that makes you play worse than you know how, including feeling tired, entitled or unbeatable.",
        "wrong": {
          "t": "Tilt is any emotion that hurts your play, not just anger."
        }
      }
    },
    "1": {
      "en": {
        "type": "scenario",
        "prompt": "You lost two buy-ins tonight. Now you play more hands and bigger pots to get even before you leave. Which kind of tilt is this?",
        "scenario": {
          "note": "Down 2 buy-ins, one hour left"
        },
        "options": [
          {
            "id": "a",
            "label": "Bad-beat tilt"
          },
          {
            "id": "b",
            "label": "Losing tilt"
          },
          {
            "id": "c",
            "label": "Winning tilt"
          },
          {
            "id": "d",
            "label": "Tired tilt"
          }
        ],
        "answer": "b",
        "explain": "Losing tilt is chasing losses: playing more hands and bigger pots to get even tonight.",
        "wrong": {
          "a": "Bad-beat tilt is anger after one strong hand loses to a lucky card.",
          "c": "Winning tilt comes after a good run, not a losing night.",
          "d": "Tired tilt slips in without strong feelings. Chasing is losing tilt."
        }
      }
    },
    "2": {
      "en": {
        "type": "choice",
        "prompt": "After a great month you feel unbeatable and start playing looser and higher. Which kind of tilt is this?",
        "options": [
          {
            "id": "a",
            "label": "Revenge tilt"
          },
          {
            "id": "b",
            "label": "Entitlement tilt"
          },
          {
            "id": "c",
            "label": "Losing tilt"
          },
          {
            "id": "d",
            "label": "Winning tilt"
          }
        ],
        "answer": "d",
        "explain": "Winning tilt is feeling unbeatable after a good run and playing too loose or too high.",
        "wrong": {
          "a": "Revenge tilt targets one player.",
          "b": "Entitlement tilt is frustration that a weaker player keeps winning your pots.",
          "c": "Losing tilt chases losses. You are running well here."
        }
      }
    },
    "3": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: tired tilt always comes with strong feelings you can notice.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "f",
        "explain": "Tired tilt is decisions slipping late in a long session, without strong feelings at all.",
        "wrong": {
          "t": "That is what makes it dangerous: it arrives quietly."
        }
      }
    },
    "4": {
      "en": {
        "type": "multi",
        "prompt": "Which are early signs of tilt in your body or thoughts? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "A clenched jaw or hot face"
          },
          {
            "id": "b",
            "label": "Thinking \"this guy again\""
          },
          {
            "id": "c",
            "label": "Calm, slow breathing"
          },
          {
            "id": "d",
            "label": "Thinking \"I have to get it back\""
          }
        ],
        "answer": [
          "a",
          "b",
          "d"
        ],
        "explain": "Body signs like a clenched jaw or hot face and thoughts like \"I have to get it back\" show up before tilt controls your decisions.",
        "wrong": {
          "c": "That is the reset, not a warning sign."
        }
      }
    },
    "5": {
      "en": {
        "type": "multi",
        "prompt": "Which actions are warning signs of tilt? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Taking time on a hard decision"
          },
          {
            "id": "b",
            "label": "Raising hands you would fold"
          },
          {
            "id": "c",
            "label": "Wanting to buy more chips at once"
          },
          {
            "id": "d",
            "label": "Calling faster than usual"
          }
        ],
        "answer": [
          "b",
          "c",
          "d"
        ],
        "explain": "Calling faster, raising hands you would fold and wanting to buy more chips at once all show tilt in your actions.",
        "wrong": {
          "a": "Thinking a hard spot through is good play, not tilt."
        }
      }
    },
    "6": {
      "en": {
        "type": "order",
        "prompt": "Put the reset plan in order.",
        "options": [
          {
            "id": "a",
            "label": "Stop: sit out or fold until calm"
          },
          {
            "id": "b",
            "label": "Move: walk away from the table"
          },
          {
            "id": "c",
            "label": "Check: can you name your next decision?"
          },
          {
            "id": "d",
            "label": "Breathe: slow, longer out than in"
          },
          {
            "id": "e",
            "label": "Write: one line on what set you off"
          }
        ],
        "answer": [
          "a",
          "b",
          "d",
          "c",
          "e"
        ],
        "explain": "Stop, move, breathe, check, then write one line. Decide it at home and use it the same way every time."
      }
    },
    "7": {
      "en": {
        "type": "choice",
        "prompt": "During the check step, you cannot describe your next decision in plain words. What do you do?",
        "options": [
          {
            "id": "a",
            "label": "Buy more chips and keep going"
          },
          {
            "id": "b",
            "label": "Play one more orbit to test it"
          },
          {
            "id": "c",
            "label": "End the session"
          }
        ],
        "answer": "c",
        "explain": "If you cannot describe your next decision in plain words, end the session. Then write one line about what set you off.",
        "wrong": {
          "a": "Wanting to keep playing right away is itself a tilt sign.",
          "b": "The check already failed. The plan says end the session."
        }
      }
    },
    "8": {
      "en": {
        "type": "scenario",
        "prompt": "Your aces lose to a set on the river. Your jaw is tight and you want to win it back right away. What do you do?",
        "scenario": {
          "heroCards": [
            "Ah",
            "Ad"
          ],
          "villainCards": [
            "Kc",
            "Kd"
          ],
          "board": [
            "Qs",
            "8h",
            "4c",
            "2d",
            "Ks"
          ]
        },
        "options": [
          {
            "id": "a",
            "label": "Raise the next hand to win it back"
          },
          {
            "id": "b",
            "label": "Buy more chips and play on"
          },
          {
            "id": "c",
            "label": "Stand up, walk and breathe first"
          }
        ],
        "answer": "c",
        "explain": "Use your reset plan: stand up, walk, breathe slowly, and return only if you can name your next decision calmly.",
        "wrong": {
          "a": "Chasing the pot back is losing tilt in action.",
          "b": "Wanting to buy more chips at once is a tilt sign. Reset first."
        }
      }
    }
  },
  "lesson-c2-d-2": {
    "0": {
      "en": {
        "type": "multi",
        "prompt": "Which belong in a session plan? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Choose the length before you start"
          },
          {
            "id": "b",
            "label": "Play until you feel tired"
          },
          {
            "id": "c",
            "label": "Stop when your focus drops"
          },
          {
            "id": "d",
            "label": "Take a short break each hour"
          }
        ],
        "answer": [
          "a",
          "c",
          "d"
        ],
        "explain": "Choose your session length before you start, take breaks, and stop when your focus drops.",
        "wrong": {
          "b": "Tired players notice their mistakes less. Stop before that."
        }
      }
    },
    "1": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: tired players tend to feel more sure of themselves.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "t",
        "explain": "Late in long sessions players miss bet sizes and call out of habit, while feeling more confident, not less.",
        "wrong": {
          "f": "That is the trap: fatigue raises confidence while it lowers decision quality."
        }
      }
    },
    "2": {
      "en": {
        "type": "choice",
        "prompt": "How can your results log show whether fatigue costs you?",
        "options": [
          {
            "id": "a",
            "label": "Count how many sessions you won"
          },
          {
            "id": "b",
            "label": "Look only at your biggest pot"
          },
          {
            "id": "c",
            "label": "Compare first hours with last hours"
          }
        ],
        "answer": "c",
        "explain": "Compare results in the first hours of your sessions with the last hours. Many players find their worst decisions late at night.",
        "wrong": {
          "a": "Win count hides when in the session mistakes happen.",
          "b": "One pot shows nothing about fatigue."
        }
      }
    },
    "3": {
      "en": {
        "type": "scenario",
        "prompt": "Your planned stop time arrives and you are up 3 buy-ins. The table is soft. What do you do?",
        "scenario": {
          "note": "Stop time 11:00 PM, now 11:00 PM"
        },
        "options": [
          {
            "id": "a",
            "label": "Play one more hour"
          },
          {
            "id": "b",
            "label": "Stop as planned"
          },
          {
            "id": "c",
            "label": "Keep playing while you are hot"
          }
        ],
        "answer": "b",
        "explain": "Pick a stop time before you sit down and keep it even when you are winning, so tiredness cannot rewrite the plan.",
        "wrong": {
          "a": "Tiredness rewrites plans. That is why the stop time is fixed in advance.",
          "c": "Winning does not change your stop time. The plan was made for this moment."
        }
      }
    },
    "4": {
      "en": {
        "type": "multi",
        "prompt": "When should you end a session early, or not start at all? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "You are already tired"
          },
          {
            "id": "b",
            "label": "You are hungry or have been drinking"
          },
          {
            "id": "c",
            "label": "Two breaks in a row show mistakes"
          },
          {
            "id": "d",
            "label": "You lost one small pot"
          }
        ],
        "answer": [
          "a",
          "b",
          "c"
        ],
        "explain": "End early if two breaks in a row show mistakes or tiredness, and avoid starting when tired, hungry or drinking.",
        "wrong": {
          "d": "One small pot is normal. It is not a fatigue sign."
        }
      }
    },
    "5": {
      "en": {
        "type": "multi",
        "prompt": "Which are good preparation for a long session? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Enough sleep before, and time to sleep after"
          },
          {
            "id": "b",
            "label": "Skip sleep to fit in more hours"
          },
          {
            "id": "c",
            "label": "Keep water at the table"
          },
          {
            "id": "d",
            "label": "Eat before you start"
          }
        ],
        "answer": [
          "a",
          "c",
          "d"
        ],
        "explain": "Sleep comes first, then food before you play and water at the table. Your body is part of your preparation.",
        "wrong": {
          "b": "Sleep comes first. Short sleep means worse decisions."
        }
      }
    },
    "6": {
      "en": {
        "type": "choice",
        "prompt": "You have had two drinks. How should that change your session?",
        "options": [
          {
            "id": "a",
            "label": "No change at all"
          },
          {
            "id": "b",
            "label": "Play more, you feel relaxed"
          },
          {
            "id": "c",
            "label": "Play less, or not at all"
          }
        ],
        "answer": "c",
        "explain": "Alcohol makes decisions looser. If you drink, it is a reason to play less, not more.",
        "wrong": {
          "a": "Alcohol loosens decisions whether you notice it or not.",
          "b": "Looser decisions cost money. Drinking is a reason to play less."
        }
      }
    },
    "7": {
      "en": {
        "type": "scenario",
        "prompt": "Three-hour plan with a break each hour. At the second break you notice you missed two easy folds. What do you do?",
        "scenario": {
          "note": "Well rested, firm stop time, second break"
        },
        "options": [
          {
            "id": "a",
            "label": "Have a coffee and add an hour"
          },
          {
            "id": "b",
            "label": "End the session early"
          },
          {
            "id": "c",
            "label": "Play faster to finish the plan"
          }
        ],
        "answer": "b",
        "explain": "Mistakes showing up at a break mean your focus has dropped. End early; the plan protects you better than willpower.",
        "wrong": {
          "a": "Adding time to a slipping session repeats the mistake.",
          "c": "Finishing the hours does not matter. Your focus already dropped."
        }
      }
    }
  },
  "lesson-c2-d-3": {
    "0": {
      "en": {
        "type": "choice",
        "prompt": "Which study plan fits the lesson best?",
        "options": [
          {
            "id": "a",
            "label": "Read whatever is newest each day"
          },
          {
            "id": "b",
            "label": "One 6-hour session a month"
          },
          {
            "id": "c",
            "label": "A few short blocks, biggest on own hands"
          }
        ],
        "answer": "c",
        "explain": "Short, regular study beats occasional marathons, and the biggest block goes to reviewing your own hands.",
        "wrong": {
          "a": "Choose topics from your own hands and notes.",
          "b": "Occasional marathons fade fast. Short, regular blocks stick."
        }
      }
    },
    "1": {
      "en": {
        "type": "order",
        "prompt": "Put the weekly study blocks in order from Monday to Sunday.",
        "options": [
          {
            "id": "a",
            "label": "Sunday: 15 min weekly check"
          },
          {
            "id": "b",
            "label": "Friday: 30 min re-read one lesson"
          },
          {
            "id": "c",
            "label": "Monday: 30 min drills on one topic"
          },
          {
            "id": "d",
            "label": "Wednesday: 45 min review three hands"
          }
        ],
        "answer": [
          "c",
          "d",
          "b",
          "a"
        ],
        "explain": "Monday drills, Wednesday review of three hands, Friday re-read one lesson, Sunday weekly check."
      }
    },
    "2": {
      "en": {
        "type": "choice",
        "prompt": "Which block is only 15 minutes long?",
        "options": [
          {
            "id": "a",
            "label": "Sunday: log, goals and next focus"
          },
          {
            "id": "b",
            "label": "Wednesday: hand review"
          },
          {
            "id": "c",
            "label": "Friday: re-read one lesson"
          },
          {
            "id": "d",
            "label": "Monday: drills"
          }
        ],
        "answer": "a",
        "explain": "Sunday, 15 minutes: the weekly check of your log, your goals and one focus for next week.",
        "wrong": {
          "b": "Wednesday is the biggest block, 45 minutes.",
          "c": "Friday is 30 minutes.",
          "d": "Monday is 30 minutes."
        }
      }
    },
    "3": {
      "en": {
        "type": "scenario",
        "prompt": "Your log shows you lose most when facing river bets. What do you study this week?",
        "scenario": {
          "note": "Results log: biggest losses come from river calls"
        },
        "options": [
          {
            "id": "a",
            "label": "The newest strategy video"
          },
          {
            "id": "b",
            "label": "River decisions, one focus"
          },
          {
            "id": "c",
            "label": "Five topics at once"
          }
        ],
        "answer": "b",
        "explain": "Choose topics from your own hands and notes, one focus per week: this week, river decisions.",
        "wrong": {
          "a": "Pick topics from your own play, not whatever is newest.",
          "c": "Many topics at once means none sticks."
        }
      }
    },
    "4": {
      "en": {
        "type": "multi",
        "prompt": "Which habits help a lesson stick? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Re-reading a lesson a week later"
          },
          {
            "id": "b",
            "label": "Practising, not only reading"
          },
          {
            "id": "c",
            "label": "Drills and quizzes"
          },
          {
            "id": "d",
            "label": "Reading many new topics once"
          }
        ],
        "answer": [
          "a",
          "b",
          "c"
        ],
        "explain": "Drills and quizzes make you recall the idea, and coming back to a lesson a week later helps it last.",
        "wrong": {
          "d": "Reading once without practice fades quickly."
        }
      }
    },
    "5": {
      "en": {
        "type": "choice",
        "prompt": "You missed a whole week of study. How do you restart?",
        "options": [
          {
            "id": "a",
            "label": "Wait for a free week"
          },
          {
            "id": "b",
            "label": "With a long marathon to catch up"
          },
          {
            "id": "c",
            "label": "With the smallest block"
          }
        ],
        "answer": "c",
        "explain": "Restart with the smallest block. The routine matters more than any single session.",
        "wrong": {
          "a": "Waiting breaks the routine further.",
          "b": "Marathons are hard to keep. Restart small."
        }
      }
    },
    "6": {
      "en": {
        "type": "choice",
        "prompt": "You stretch Wednesday's hand review from 45 to 60 minutes. What share of the week is it now?",
        "options": [
          {
            "id": "a",
            "label": "50%"
          },
          {
            "id": "b",
            "label": "37.5%"
          },
          {
            "id": "c",
            "label": "60%"
          },
          {
            "id": "d",
            "label": "About 44.4%"
          }
        ],
        "answer": "d",
        "explain": "The week becomes 30 + 60 + 30 + 15 = 135 minutes, and 60 / 135 is about 44.4%. At 45 of 120 it was 37.5%.",
        "wrong": {
          "a": "60 / 120 forgets that the week grew to 135 minutes.",
          "b": "That was the share at 45 minutes.",
          "c": "That treats minutes as a percent."
        }
      }
    }
  },
  "lesson-c2-d-4": {
    "0": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: a hand review judges the result, so a hand you won was played well.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "f",
        "explain": "A review checks each decision, not the result. A good decision can lose and a bad one can win.",
        "wrong": {
          "t": "Results swing. Judge the decision with what you knew at the time."
        }
      }
    },
    "1": {
      "en": {
        "type": "multi",
        "prompt": "Which hands are worth reviewing? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Every routine preflop fold"
          },
          {
            "id": "b",
            "label": "Spots where you were unsure"
          },
          {
            "id": "c",
            "label": "Hands where you broke your own rule"
          },
          {
            "id": "d",
            "label": "Big pots you won or lost"
          }
        ],
        "answer": [
          "b",
          "c",
          "d"
        ],
        "explain": "Choose two or three hands per session where the decision was hard or a lot of chips moved.",
        "wrong": {
          "a": "You cannot review every hand. Pick hard or costly ones."
        }
      }
    },
    "2": {
      "en": {
        "type": "scenario",
        "prompt": "You have time to review one hand from tonight. Which do you pick?",
        "scenario": {
          "note": "A: folded 7-2 under the gun. B: called off your stack against your stop-loss rule. C: won the blinds with a raise."
        },
        "options": [
          {
            "id": "a",
            "label": "A: the 7-2 fold"
          },
          {
            "id": "b",
            "label": "B: the hand that broke your rule"
          },
          {
            "id": "c",
            "label": "C: the blinds you won"
          }
        ],
        "answer": "b",
        "explain": "Hands where you broke one of your own rules are among the most useful to review.",
        "wrong": {
          "a": "A routine fold teaches nothing new.",
          "c": "A small, easy pot is not where your leaks hide."
        }
      }
    },
    "3": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: at each decision in a review, you write what you learned at showdown.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "f",
        "explain": "Write what you knew at that moment, not what showdown revealed. That keeps the review fair to your past self.",
        "wrong": {
          "t": "Showdown knowledge was not available then. Judge with what you knew."
        }
      }
    },
    "4": {
      "en": {
        "type": "scenario",
        "prompt": "In review: on the river you called a bet of 30 into a pot of 90. How often did you need to win?",
        "scenario": {
          "heroCards": [
            "Qh",
            "Jh"
          ],
          "board": [
            "Qs",
            "9d",
            "5c",
            "4h",
            "2s"
          ],
          "pot": 90,
          "toCall": 30,
          "note": "Villain bets 30 into 90"
        },
        "options": [
          {
            "id": "a",
            "label": "30%"
          },
          {
            "id": "b",
            "label": "20%"
          },
          {
            "id": "c",
            "label": "25%"
          },
          {
            "id": "d",
            "label": "33%"
          }
        ],
        "answer": "b",
        "explain": "You call 30 to win a final pot of 90 + 30 + 30 = 150, so you need 30 / 150 = 20% equity.",
        "wrong": {
          "a": "Divide your call by the final pot: 30 / 150.",
          "c": "That is 30 / 120, which leaves your own call out of the final pot.",
          "d": "That is 30 / 90. Use the whole final pot, including both bets."
        }
      }
    },
    "5": {
      "en": {
        "type": "choice",
        "prompt": "Your review shows a pot-odds mistake. What goes in your next drill block?",
        "options": [
          {
            "id": "a",
            "label": "Nothing, just play more"
          },
          {
            "id": "b",
            "label": "Whatever topic is newest"
          },
          {
            "id": "c",
            "label": "Pot-odds drills"
          }
        ],
        "answer": "c",
        "explain": "Turn what you find into practice: a pot-odds mistake means your next drill block is on pot odds.",
        "wrong": {
          "a": "Practice is how a fix sticks.",
          "b": "Study what your own play shows."
        }
      }
    },
    "6": {
      "en": {
        "type": "choice",
        "prompt": "Which tool checks how often your hand wins against a range?",
        "options": [
          {
            "id": "a",
            "label": "Mistake Vault warm-up"
          },
          {
            "id": "b",
            "label": "The Felt Lab"
          },
          {
            "id": "c",
            "label": "Session Notes"
          },
          {
            "id": "d",
            "label": "Equity Calculator"
          }
        ],
        "answer": "d",
        "explain": "The Equity Calculator checks how often your hand wins against a range. The Felt Lab replays decisions at a practice table.",
        "wrong": {
          "a": "That retries Course 1 questions you missed.",
          "b": "The Felt Lab replays decisions with guidance.",
          "c": "Session Notes save hands and thoughts after a session."
        }
      }
    },
    "7": {
      "en": {
        "type": "order",
        "prompt": "Put the five-step review routine in order.",
        "options": [
          {
            "id": "a",
            "label": "Note what you knew at each decision"
          },
          {
            "id": "b",
            "label": "Decide: good, close or mistake"
          },
          {
            "id": "c",
            "label": "Write the facts: stacks, positions, sizes"
          },
          {
            "id": "d",
            "label": "Build their range and count combos"
          },
          {
            "id": "e",
            "label": "Check the price, outs and equity"
          }
        ],
        "answer": [
          "c",
          "a",
          "d",
          "e",
          "b"
        ],
        "explain": "Facts first, then what you knew, the opponent's range, the math, and finally a verdict with one sentence why."
      }
    }
  },
  "lesson-c2-d-5": {
    "0": {
      "en": {
        "type": "choice",
        "prompt": "Which of these is a process goal?",
        "options": [
          {
            "id": "a",
            "label": "Win 2,000 this month"
          },
          {
            "id": "b",
            "label": "Reach 2/5 by summer"
          },
          {
            "id": "c",
            "label": "Review three hands every week"
          }
        ],
        "answer": "c",
        "explain": "Results swing too much to be your goal. A process goal names an action you control.",
        "wrong": {
          "a": "That names an outcome, which depends on luck.",
          "b": "That is a result goal. Swings decide when it happens."
        }
      }
    },
    "1": {
      "en": {
        "type": "multi",
        "prompt": "Pick every process goal.",
        "options": [
          {
            "id": "a",
            "label": "Review hands every week"
          },
          {
            "id": "b",
            "label": "Play only your planned stakes"
          },
          {
            "id": "c",
            "label": "Win a certain amount"
          },
          {
            "id": "d",
            "label": "Follow your stop-loss"
          }
        ],
        "answer": [
          "a",
          "b",
          "d"
        ],
        "explain": "A process goal names an action, such as following your stop-loss. A result goal names an outcome.",
        "wrong": {
          "c": "That names an outcome, so it is a result goal."
        }
      }
    },
    "2": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: over a single week, a true winner can easily show a loss.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "t",
        "explain": "Results are wide over a few thousand hands, so goals you control keep you improving through losing weeks.",
        "wrong": {
          "f": "Unit A showed it: short samples swing far more than a week can settle."
        }
      }
    },
    "3": {
      "en": {
        "type": "choice",
        "prompt": "Which goal is fully in your control?",
        "options": [
          {
            "id": "a",
            "label": "Finish the week ahead"
          },
          {
            "id": "b",
            "label": "Never lose a big pot"
          },
          {
            "id": "c",
            "label": "Use the reset plan whenever tilt starts"
          }
        ],
        "answer": "c",
        "explain": "Completing the study routine and using the reset plan are actions you choose. A winning week depends on cards too.",
        "wrong": {
          "a": "A winning week depends on luck as well as play.",
          "b": "Cards decide some big pots, whatever you do."
        }
      }
    },
    "4": {
      "en": {
        "type": "truefalse",
        "prompt": "True or false: a good enough course or strategy guarantees a profit at poker.",
        "options": [
          {
            "id": "t",
            "label": "True"
          },
          {
            "id": "f",
            "label": "False"
          }
        ],
        "answer": "f",
        "explain": "No course or strategy guarantees profit, and after rake many players lose over time. Play only with money you can afford to lose.",
        "wrong": {
          "t": "Skill improves decisions, but swings and rake mean no guarantee."
        }
      }
    },
    "5": {
      "en": {
        "type": "multi",
        "prompt": "Which habits keep poker in its place? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Never borrow to play"
          },
          {
            "id": "b",
            "label": "Use bill money when you run well"
          },
          {
            "id": "c",
            "label": "Follow the legal age and local rules"
          },
          {
            "id": "d",
            "label": "Set time limits as well as money limits"
          }
        ],
        "answer": [
          "a",
          "c",
          "d"
        ],
        "explain": "Set time and money limits, never borrow or use bill money, and follow the legal age and rules where you live.",
        "wrong": {
          "b": "Never use money meant for bills, however you are running."
        }
      }
    },
    "6": {
      "en": {
        "type": "multi",
        "prompt": "Which are warning signs that play has become a problem? Pick every one.",
        "options": [
          {
            "id": "a",
            "label": "Borrowing to play"
          },
          {
            "id": "b",
            "label": "Logging every session"
          },
          {
            "id": "c",
            "label": "Chasing losses"
          },
          {
            "id": "d",
            "label": "Hiding how much you play"
          }
        ],
        "answer": [
          "a",
          "c",
          "d"
        ],
        "explain": "Chasing losses, hiding play or spending, borrowing to play and feeling unable to stop are signs to talk to someone.",
        "wrong": {
          "b": "Honest logging is a healthy habit, not a warning sign."
        }
      }
    },
    "7": {
      "en": {
        "type": "choice",
        "prompt": "In the United States, which free, 24 hour helpline can you call?",
        "options": [
          {
            "id": "a",
            "label": "911"
          },
          {
            "id": "b",
            "label": "1-800-GAMBLER"
          },
          {
            "id": "c",
            "label": "There is no helpline"
          }
        ],
        "answer": "b",
        "explain": "The National Problem Gambling Helpline is 1-800-GAMBLER. Outside the US, search for your country's helpline, and use site limits or self-exclusion.",
        "wrong": {
          "a": "That is for emergencies. The problem gambling helpline is 1-800-GAMBLER.",
          "c": "There is: 1-800-GAMBLER, free and open 24 hours a day."
        }
      }
    },
    "8": {
      "en": {
        "type": "choice",
        "prompt": "What is your plan for the next thirty days?",
        "options": [
          {
            "id": "a",
            "label": "Ten goals, checked when you remember"
          },
          {
            "id": "b",
            "label": "One result goal, checked at month end"
          },
          {
            "id": "c",
            "label": "Three process goals, checked each Sunday"
          }
        ],
        "answer": "c",
        "explain": "Pick three process goals, write them in your log and check them every Sunday.",
        "wrong": {
          "a": "Too many goals and no check day means none stick.",
          "b": "Result goals depend on luck. Pick process goals."
        }
      }
    },
    "9": {
      "en": {
        "type": "choice",
        "prompt": "Over 1,500 hands, where could a real 5 big blind per 100 winner's results land?",
        "options": [
          {
            "id": "a",
            "label": "About 4 to 6 per 100"
          },
          {
            "id": "b",
            "label": "About -35 to 45 per 100"
          },
          {
            "id": "c",
            "label": "Always above 0"
          }
        ],
        "answer": "b",
        "explain": "Anywhere from about -35 to 45 big blinds per 100, which is why \"win this week\" is a poor goal and \"review three hands\" is a good one.",
        "wrong": {
          "a": "Far too narrow for 1,500 hands.",
          "c": "A real winner can easily show a loss over 1,500 hands."
        }
      }
    }
  }
};
