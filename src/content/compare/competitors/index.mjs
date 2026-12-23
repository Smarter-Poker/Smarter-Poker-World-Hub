/**
 * COMPETITOR FACTS (2026-12-23). What we say about another company, once.
 *
 * Every price, platform and "it does not have this" we print about a
 * competitor is a record here: the value, the https page it was read from and
 * the day it was read. One file per competitor, so a page imports the two or
 * three it compares and not the rest. This index is for tests, the Markdown
 * twins and server code; do not import it from a page or component.
 *
 * `factValue` and `sourcesFor` are for copy that cannot import one file each.
 *
 * To change a claim: open the source, read it, change `value` and
 * `dateChecked` together. A fact nobody publishes says so in `value`
 * ("Not Listed On Its Site When We Checked"); it is never guessed.
 *
 * Law: __tests__/competitor-claims-have-a-source.law.test.mjs
 */
import { competitorSources, factsOf } from '../competitorSources.mjs';
import equilab from './equilab.mjs';
import icmizer from './icmizer.mjs';
import gtoWizard from './gto-wizard.mjs';
import pokerbase from './pokerbase.mjs';
import pokerBankrollTracker from './poker-bankroll-tracker.mjs';
import pokerIncome from './poker-income.mjs';
import pokercode from './pokercode.mjs';
import pokercoaching from './pokercoaching.mjs';
import upswing from './upswing.mjs';
import lucid from './lucid.mjs';
import runItOnce from './run-it-once.mjs';
import fearlessRiver from './fearless-river.mjs';
import dto from './dto.mjs';
import piosolver from './piosolver.mjs';
import monkersolver from './monkersolver.mjs';
import flopzilla from './flopzilla.mjs';
import gtoPlus from './gto-plus.mjs';
import holdemManager from './holdem-manager.mjs';
import pokertracker from './pokertracker.mjs';
import hrc from './hrc.mjs';
import deepsolver from './deepsolver.mjs';
import sharp from './sharp.mjs';
import pokeratlas from './pokeratlas.mjs';
import bravo from './bravo.mjs';
import lynxpoker from './lynxpoker.mjs';
import tournamentDirector from './tournament-director.mjs';
import pokerbros from './pokerbros.mjs';
import pppoker from './pppoker.mjs';
import clubgg from './clubgg.mjs';
import pokerrrr2 from './pokerrrr-2.mjs';
import chipsOfFury from './chips-of-fury.mjs';
import pokerPatio from './poker-patio.mjs';
import pokernow from './pokernow.mjs';
import freebetrange from './freebetrange.mjs';
import tablesready from './tablesready.mjs';
import livePokerTheory from './live-poker-theory.mjs';
import pokerup from './pokerup.mjs';
import texassolver from './texassolver.mjs';
import ploMastermind from './plo-mastermind.mjs';

export const COMPETITORS = Object.freeze({
  equilab,
  icmizer,
  'gto-wizard': gtoWizard,
  pokerbase,
  'poker-bankroll-tracker': pokerBankrollTracker,
  'poker-income': pokerIncome,
  pokercode,
  pokercoaching,
  upswing,
  lucid,
  'run-it-once': runItOnce,
  'fearless-river': fearlessRiver,
  dto,
  piosolver,
  monkersolver,
  flopzilla,
  'gto-plus': gtoPlus,
  'holdem-manager': holdemManager,
  pokertracker,
  hrc,
  deepsolver,
  sharp,
  pokeratlas,
  bravo,
  lynxpoker,
  'tournament-director': tournamentDirector,
  pokerbros,
  pppoker,
  clubgg,
  'pokerrrr-2': pokerrrr2,
  'chips-of-fury': chipsOfFury,
  'poker-patio': pokerPatio,
  pokernow,
  freebetrange,
  tablesready,
  'live-poker-theory': livePokerTheory,
  pokerup,
  texassolver,
  'plo-mastermind': ploMastermind,
});

/** One recorded value. A missing record throws, so copy cannot fall back to a guess. */
export function factValue(id, key) {
  const fact = COMPETITORS[id]?.facts[key];
  if (!fact) throw new Error(`No competitor record for ${id}.${key}`);
  return fact.value;
}

/** The dated source line for a page that names these competitors. */
export const sourcesFor = (...ids) => competitorSources(factsOf(...ids.map((id) => COMPETITORS[id])));
