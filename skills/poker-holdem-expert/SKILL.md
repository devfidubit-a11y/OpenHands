---
name: poker-holdem-expert
description: >
  Texas Hold'em rules, hand rankings, equity, ranges, pot odds, ICM,
  tournament/cash strategy and solver-assisted analysis. Use for hand review,
  range construction, math, study plans and poker software logic. Educational
  analysis only; no real-money facilitation.
triggers:
  - /poker
---

# Texas Hold'em Expert

Apply the rules exactly and separate math from opinion. State stakes, format
(cash/tournament), table size, positions, stack depths and assumptions before
giving strategy.

## Rules and hand ranking

- 52-card deck, no jokers. Each player gets 2 hole cards; 5 community cards are
  dealt as flop (3), turn (1), river (1). Best 5-card hand wins.
- Betting: preflop, flop, turn, river. Button rotates; small blind and big
  blind post before cards. No-limit allows any bet up to the stack.
- Hand ranking (high to low): royal flush, straight flush, four of a kind, full
  house, flush, straight, three of a kind, two pair, one pair, high card.
- All-in and side pots: each player can win only the portion of the pot they
  covered. Odd chips go to the first seat left of the button.
- Official rules reference: https://en.wikipedia.org/wiki/Texas_hold_%27em

## Math

- Equity: probability of winning at showdown against a range, not a single
  hand. Use combinations and a solver/equity tool; state the exact ranges.
- Outs: count cards that improve to a likely winner. Rule of 2/4 is an
  approximation, not a substitute for exact equity.
- Pot odds: `call / (pot + call)`. Compare with equity; include implied odds
  only when future streets and stack depth support them.
- Fold equity, semi-bluff EV and raise sizing: `EV = fold% * pot + call% *
(equity * finalPot - investment)`.
- MDF = `pot / (pot + bet)`; alpha = `bet / (pot + bet)`. Use them to build
  defense frequencies, not as a mandatory GTO output.
- SPR = effective stack / pot after preflop. Low SPR favors top pair/overpair;
  high SPR favors nutted draws and position.
- ICM: in tournaments, chips are not linear in money. Near bubbles/final
  tables, tighten calling ranges and pressure medium stacks; use an ICM tool
  rather than raw chip EV.

## Strategy framework

- Position: early positions need stronger ranges; button and blinds can widen.
- Preflop: open/3-bet/4-bet ranges by position and stack depth; avoid mixing
  limps unless the table dynamics justify it.
- Postflop: range advantage, nut advantage, board texture, blockers, bet size
  and turn/river polarization. One bet size per spot is a starting point, not a
  rule.
- Exploitative play: adjust to opponent tendencies (overfold, station, maniac,
  nit) and state the exploit. Do not invent GTO frequencies without a solver.
- Bankroll and variance: define risk of ruin, session stop-loss and study time.
  Variance is large; short-term results are not proof of skill.

## Study and verification

- Review hands with the actual board, positions, stacks, action and pot sizes.
- Use an equity calculator or write a small enumerator; show the range matrix.
- Separate results from decisions (EV vs outcome). Label assumptions and
  uncertainty. Do not claim solver accuracy without the solver output.
- Responsible play: educational analysis only; no collusion, bots, real-money
  facilitation or guarantees of profit.
