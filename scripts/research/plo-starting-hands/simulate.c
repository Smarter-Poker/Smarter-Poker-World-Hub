/*
 * PLO5 and PLO6 starting-hand equities by hand class.
 *
 * usage: simulate <5|6> <deals> <seed>          whole deck, every class at once
 *        simulate <5|6> <deals> <seed> <high>   only the straight run from <high> down
 *        simulate <5|6> count                   exact number of hands in each class
 *        simulate <4|5|6> exact <card ids...>    two hands, every possible board
 *        simulate <5|6> <deals> <seed> verify   one line per deal, for build.mjs to
 *                                               re-score with the site's own engine
 *
 * Each deal gives cards to the hero and three opponents, then a full board. The
 * hero is scored against the first opponent (heads-up) and against all three
 * (four-way). Split pots count as the hero's share. Output is JSON lines.
 *
 * Cards are 0..51 as in src/lib/poker/pokerOddsEngine.js: rank = id / 4 (0 = two,
 * 12 = ace), suit = id % 4.
 */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static uint64_t state[4];
static uint64_t splitmix(uint64_t *x) {
  uint64_t z = (*x += 0x9e3779b97f4a7c15ULL);
  z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL;
  z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL;
  return z ^ (z >> 31);
}
static inline uint64_t rotl(uint64_t x, int k) { return (x << k) | (x >> (64 - k)); }
static inline uint64_t next64(void) { /* xoshiro256** */
  const uint64_t result = rotl(state[1] * 5, 7) * 9, t = state[1] << 17;
  state[2] ^= state[0]; state[3] ^= state[1]; state[1] ^= state[2]; state[0] ^= state[3];
  state[2] ^= t; state[3] = rotl(state[3], 45);
  return result;
}
/* Uniform in [0, n) with no modulo bias (Lemire). */
static inline uint32_t below(uint32_t n) {
  uint64_t m = (uint64_t)(uint32_t)(next64() >> 32) * n;
  if ((uint32_t)m < n) {
    const uint32_t floor = -n % n;
    while ((uint32_t)m < floor) m = (uint64_t)(uint32_t)(next64() >> 32) * n;
  }
  return m >> 32;
}

/* A score that orders five-card hands: category, then ranks by count. */
static uint32_t score5(const int *r, int flush) {
  int count[13] = {0};
  for (int i = 0; i < 5; i++) count[r[i]]++;
  int order[5], n = 0;
  for (int c = 4; c >= 1; c--)
    for (int k = 12; k >= 0; k--) if (count[k] == c) order[n++] = k;
  int straight = -1;
  if (n == 5) {
    if (order[0] - order[4] == 4) straight = order[0];
    else if (order[0] == 12 && order[1] == 3) straight = 3; /* wheel */
  }
  int category;
  if (straight >= 0) category = flush ? 8 : 4;
  else if (flush) category = 5;
  else if (count[order[0]] == 4) category = 7;
  else if (count[order[0]] == 3) category = n == 2 ? 6 : 3;
  else if (count[order[0]] == 2) category = n == 3 ? 2 : 1;
  else category = 0;
  uint32_t score = category;
  if (straight >= 0) return (score << 20) | straight;
  for (int i = 0; i < 5; i++) score = (score << 4) | (i < n ? order[i] : 0);
  return score;
}

static int pairId[13][13], tripleId[13][13][13];
static uint32_t offsuit[91][455], suited[8192];

static void buildTables(void) {
  int p = 0, t = 0;
  static int pr[91][2], tr[455][3];
  for (int a = 0; a < 13; a++) for (int b = a; b < 13; b++) {
    pairId[a][b] = pairId[b][a] = p; pr[p][0] = a; pr[p++][1] = b;
  }
  for (int a = 0; a < 13; a++) for (int b = a; b < 13; b++) for (int c = b; c < 13; c++) {
    tripleId[a][b][c] = tripleId[a][c][b] = tripleId[b][a][c] = tripleId[b][c][a] = tripleId[c][a][b] = tripleId[c][b][a] = t;
    tr[t][0] = a; tr[t][1] = b; tr[t++][2] = c;
  }
  for (int i = 0; i < p; i++) for (int j = 0; j < t; j++) {
    int r[5] = {pr[i][0], pr[i][1], tr[j][0], tr[j][1], tr[j][2]}, count[13] = {0}, five = 0;
    for (int k = 0; k < 5; k++) if (++count[r[k]] == 5) five = 1;
    offsuit[i][j] = five ? 0 : score5(r, 0);
  }
  for (int m = 0; m < 8192; m++) if (__builtin_popcount(m) == 5) {
    int r[5], n = 0;
    for (int k = 0; k < 13; k++) if (m >> k & 1) r[n++] = k;
    suited[m] = score5(r, 1);
  }
}

typedef struct { int id[10], suit[10], mask[10]; } Board;
static void readBoard(const int *b, Board *out) {
  int n = 0;
  for (int i = 0; i < 5; i++) for (int j = i + 1; j < 5; j++) for (int k = j + 1; k < 5; k++, n++) {
    out->id[n] = tripleId[b[i] >> 2][b[j] >> 2][b[k] >> 2];
    const int s = b[i] & 3;
    out->suit[n] = s == (b[j] & 3) && s == (b[k] & 3) ? s : -1;
    out->mask[n] = 1 << (b[i] >> 2) | 1 << (b[j] >> 2) | 1 << (b[k] >> 2);
  }
}
/* Omaha: exactly two of the hand's cards and three of the board's. */
static uint32_t best(const int *h, int cards, const Board *b) {
  uint32_t top = 0;
  for (int i = 0; i < cards; i++) for (int j = i + 1; j < cards; j++) {
    const uint32_t *row = offsuit[pairId[h[i] >> 2][h[j] >> 2]];
    const int s = (h[i] & 3) == (h[j] & 3) ? h[i] & 3 : 9, m = 1 << (h[i] >> 2) | 1 << (h[j] >> 2);
    for (int k = 0; k < 10; k++) {
      const uint32_t v = b->suit[k] == s ? suited[m | b->mask[k]] : row[b->id[k]];
      if (v > top) top = v;
    }
  }
  return top;
}

/* Class = highest pair (12 = aces ... 0 = twos, 13 = no pair) and how many suits
   hold two or more of the hand's cards. */
static inline void classify(const int *h, int cards, int *pair, int *suits) {
  int rank[13] = {0}, suit[4] = {0};
  for (int i = 0; i < cards; i++) { rank[h[i] >> 2]++; suit[h[i] & 3]++; }
  *pair = 13;
  for (int r = 12; r >= 0; r--) if (rank[r] >= 2) { *pair = r; break; }
  *suits = 0;
  for (int s = 0; s < 4; s++) *suits += suit[s] >= 2;
}

typedef struct { uint64_t n; double hu, hu2, four, four2; } Cell;

int main(int argc, char **argv) {
  if (argc < 3) return fprintf(stderr, "see the header for usage\n"), 2;
  const int cards = atoi(argv[1]);
  if (cards < 4 || cards > 6) return 2;

  if (!strcmp(argv[2], "exact")) {
    if (argc != 3 + cards * 2) return 2;
    int h[12], used[52] = {0}, left[52], m = 0, b[5];
    for (int i = 0; i < cards * 2; i++) {
      h[i] = atoi(argv[3 + i]);
      if (h[i] < 0 || h[i] > 51 || used[h[i]]++) return 2;
    }
    for (int i = 0; i < 52; i++) if (!used[i]) left[m++] = i;
    buildTables();
    uint64_t win = 0, tie = 0, boards = 0;
    Board board;
    for (int i = 0; i < m; i++) for (int j = i + 1; j < m; j++) for (int k = j + 1; k < m; k++)
      for (int l = k + 1; l < m; l++) for (int o = l + 1; o < m; o++, boards++) {
        b[0] = left[i], b[1] = left[j], b[2] = left[k], b[3] = left[l], b[4] = left[o];
        readBoard(b, &board);
        const uint32_t x = best(h, cards, &board), y = best(h + cards, cards, &board);
        win += x > y; tie += x == y;
      }
    printf("{\"boards\":%llu,\"equity\":%.4f,\"tie\":%.4f}\n", (unsigned long long)boards, 100.0 * (win + tie * 0.5) / boards, 100.0 * tie / boards);
    return 0;
  }
  if (cards == 4) return 2;
  static Cell cell[14][4];

  if (!strcmp(argv[2], "count")) {
    int h[6];
    for (h[0] = 0; h[0] < 52; h[0]++) for (h[1] = h[0] + 1; h[1] < 52; h[1]++) for (h[2] = h[1] + 1; h[2] < 52; h[2]++)
      for (h[3] = h[2] + 1; h[3] < 52; h[3]++) for (h[4] = h[3] + 1; h[4] < 52; h[4]++)
        for (h[5] = cards == 6 ? h[4] + 1 : 51; h[5] < 52; h[5]++) {
          int p, s; classify(h, cards, &p, &s); cell[p][s].n++;
        }
    for (int p = 13; p >= 0; p--) for (int s = 0; s < 4; s++) if (cell[p][s].n)
      printf("{\"pair\":%d,\"suits\":%d,\"hands\":%llu}\n", p, s, (unsigned long long)cell[p][s].n);
    return 0;
  }

  const uint64_t deals = strtoull(argv[2], 0, 10);
  uint64_t seed = strtoull(argv[3], 0, 10);
  for (int i = 0; i < 4; i++) state[i] = splitmix(&seed);
  const int verify = argc > 4 && !strcmp(argv[4], "verify");
  const int run = argc > 4 && !verify ? atoi(argv[4]) : -1;
  buildTables();

  int deck[52];
  for (int i = 0; i < 52; i++) deck[i] = i;
  const int need = cards * 4 + 5;
  for (uint64_t d = 0; d < deals; d++) {
    int from = 0;
    if (run >= 0) { /* five or six ranks in a row, each in a random suit */
      for (int i = 0; i < cards; i++) {
        const int rank = (run - i + 13) % 13, card = rank * 4 + (int)below(4);
        for (int j = i; j < 52; j++) if (deck[j] == card) { deck[j] = deck[i]; deck[i] = card; break; }
      }
      from = cards;
    }
    for (int i = from; i < need; i++) {
      const int j = i + (int)below(52 - i), t = deck[i];
      deck[i] = deck[j]; deck[j] = t;
    }
    Board board;
    readBoard(deck + cards * 4, &board);
    uint32_t s[4];
    for (int p = 0; p < 4; p++) s[p] = best(deck + cards * p, cards, &board);
    const double hu = s[0] > s[1] ? 1 : s[0] == s[1] ? 0.5 : 0;
    double four = 0;
    if (s[0] >= s[1] && s[0] >= s[2] && s[0] >= s[3]) four = 1.0 / (1 + (s[0] == s[1]) + (s[0] == s[2]) + (s[0] == s[3]));
    if (verify) {
      printf("{\"cards\":[");
      for (int i = 0; i < need; i++) printf("%s%d", i ? "," : "", deck[i]);
      printf("],\"hu\":%.17g,\"four\":%.17g}\n", hu, four);
      continue;
    }
    int p, k;
    classify(deck, cards, &p, &k);
    if (run >= 0) p = 13, k = 0;
    Cell *c = &cell[p][k];
    c->n++; c->hu += hu; c->hu2 += hu * hu; c->four += four; c->four2 += four * four;
  }
  for (int p = 13; p >= 0; p--) for (int s = 0; s < 4; s++) if (cell[p][s].n)
    printf("{\"pair\":%d,\"suits\":%d,\"n\":%llu,\"hu\":%.17g,\"hu2\":%.17g,\"four\":%.17g,\"four2\":%.17g}\n",
      p, s, (unsigned long long)cell[p][s].n, cell[p][s].hu, cell[p][s].hu2, cell[p][s].four, cell[p][s].four2);
  return 0;
}
