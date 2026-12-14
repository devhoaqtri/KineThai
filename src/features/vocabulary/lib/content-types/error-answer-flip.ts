export type ErrorMarkingAnswerScene = {
  phase: "answer";
  corrected: string;
  translation: string;
  accents: string[];
};

// Written divisions for the English sentences in the proofreading deck. The
// divisions are visual only; keep unfamiliar spellings whole until reviewed.
const divisions = new Map(
  [
    "ac.cept ac.cepts ac.cess ad.dress ad.vice ad.vise af.fect af.fects af.ter af.ter.noon",
    "a.gen.cy a.gree a.greed a.head al.ways an.nounce.ment an.oth.er an.swer an.y an.y.way",
    "a.pol.o.gy ap.peal.ing ap.ples ap.plied ap.pre.ci.ate ap.proved ar.rive ar.rived",
    "as.so.ci.at.ed at.ten.dance a.way bak.er.y bal.co.ny be.cause be.fore be.side be.sides be.tween",
    "blan.ket bor.ing bor.row bot.tles broth.er bus.y cab.in call.ing calm.ly cam.pus car.ry caus.ing",
    "cen.ter charg.er check.up chil.dren class.es cof.fee com.mutes com.pared com.ple.ment",
    "com.pli.ment con.cert con.sult.ed con.tains coun.cil coun.ter cous.in cov.er dai.ly dead.line",
    "de.cid.ed de.ci.sion de.lay de.liv.er.y de.pends de.spite de.tails did.n't dig.i.tal",
    "din.ner dis.cussed dish.es does.n't dur.ing ear.li.er ear.ly eas.y ec.o.nom.ic ec.o.nom.i.cal",
    "ef.fect emp.ty en.joy en.joys e.nough en.roll.ment en.ter en.tries e.quip.ment es.ti.mates",
    "ev.er.y ev.i.dence ex.cept ex.plain ex.ten.sion ex.tra fall.ing fer.ry few.er fig.ure fig.ures",
    "fi.nal.ly fin.ish fix.ing flash.light fluc.tu.at.ed flu.ent.ly foot.ball fore.cast for.ward",
    "fri.day gal.ler.y get.ting hap.py har.bor hard.ly have.n't heav.y high.er ho.tel in.di.cate",
    "in.doors in.side in.ter.est.ed in.ter.est.ing is.land is.n't jour.ney kay.ak late.ly la.ter",
    "li.brar.y lis.ten lit.tle lock.ers lock.ing look.ing low.er ma.chine man.aged man.y mar.ket",
    "meas.ure meet.ing mix.ing mod.el mo.ment mon.day mon.days month.ly morn.ing mu.se.um nar.row",
    "no.tice.a.ble num.ber ob.ser.va.tions of.fer of.fice ol.ives on.line o.pens",
    "oth.er out.put out.side o.ver o.ver.night pan.els pass.es peach.es per.cent.age per.son.al",
    "per.son.nel pho.to plat.form play.ing pos.si.ble pre.fer pric.es prin.ci.pal prin.ci.ple",
    "print.ed prob.lems pro.gram prog.ress pro.pos.al pro.vides ques.tion qui.et qui.et.est",
    "rath.er read.ing read.y rea.son re.ceipt re.cord.ed re.cy.cling re.duce re.duc.es re.hears.al",
    "re.mem.ber re.placed re.ply re.port re.port.ed re.sched.ule re.spon.dents re.sponse re.vi.sion",
    "rid.er.ship sam.ple sat.is.fac.tion sched.ule sec.ond serv.ice short.er sis.ter sketch.ing",
    "slight.ly slip.per.y slow.down small.er so.lar sor.ry sta.tion stay.ing stead.y stu.dents",
    "stud.y sud.den.ly sug.gest.ed sug.gests suit.case sur.vey ta.bles tak.ing talk.ing tax.i",
    "teach.er tem.per.a.tures ten.ants through.out tick.et tick.ets time.ta.ble to.day to.mor.row",
    "to.night traf.fic trans.port trav.el tri.al tues.day um.brel.la un.der u.nits up.dates up.stairs",
    "use.ful us.ing ver.sus ver.y vis.it vis.i.tors wait.ed wak.ing walk.ing wal.let wa.ter",
    "wa.ter.ing week.ends week.ly where.as win.dows win.ter won.der work.shop yes.ter.day",
  ].flatMap((line) =>
    line.split(" ").map((word) => {
      const parts = word.split(".");
      return [parts.join(""), parts] as const;
    }),
  ),
);

function splitEnglish(token: string): string[] {
  const match = /^([^\p{L}]*)(\p{L}+(?:['’]\p{L}+)*)([^\p{L}]*)$/u.exec(token);
  if (!match) {
    const groups = token.split(/(?<=[\p{L}]-)(?=\p{L})/u);
    return groups.length > 1 ? groups.flatMap(splitEnglish) : [token];
  }
  const [, before, word, after] = match;
  const parts = divisions.get(word!.toLowerCase().replaceAll("’", "'"));
  if (!parts) return [token];
  let offset = before!.length;
  return parts.map((part, index) => {
    const slice = token.slice(offset, offset + part.length);
    offset += part.length;
    return (index === 0 ? before : "") + slice + (index === parts.length - 1 ? after : "");
  });
}

type FlipToken = { text: string; parts: string[] };

/** Preserve actual spaces and keep each word together while its pieces turn. */
export function answerFlipTokens(text: string, lang: "en" | "vi"): FlipToken[] {
  return text
    .split(/([^\S\u00a0\u202f]+)/u)
    .filter(Boolean)
    .map((token) => ({
      text: token,
      parts: /^\s+$/u.test(token)
        ? []
        : lang === "en"
          ? splitEnglish(token)
          : token.split(/([\u00a0\u202f])/u).filter(Boolean),
    }));
}

export function flipUnitCount(tokens: readonly FlipToken[]) {
  return tokens.reduce(
    (total, token) => total + token.parts.filter((part) => /\S/u.test(part)).length,
    0,
  );
}

export function errorAnswerTiming({ corrected, translation }: ErrorMarkingAnswerScene) {
  const englishWords = corrected.trim().split(/\s+/).length;
  const frontCount = flipUnitCount(answerFlipTokens(corrected, "en"));
  const backCount = flipUnitCount(answerFlipTokens(translation, "vi"));
  const flipAt = Math.max(2.8, englishWords * 0.24);
  const flipStep = 0.075;
  const flipFor = 0.28;
  const frontEnd = flipAt + Math.max(frontCount - 1, 0) * flipStep + flipFor;
  // If every row overlaps, the translation can wait for the whole English face to clear.
  const end = frontEnd + Math.max(backCount - 1, 0) * flipStep + flipFor;
  const duration = end + Math.max(2.4, backCount * 0.19);
  return { flipAt, flipStep, flipFor, frontEnd, end, duration };
}

type FlipRect = { left: number; right: number; top: number; bottom: number };
type TurnRhythm = { flipAt: number; flipStep: number; flipFor: number };

/** Start the back half at the paired front's edge, or later if their ink would collide. */
export function planBackTurns(
  front: readonly FlipRect[],
  back: readonly FlipRect[],
  { flipAt, flipStep, flipFor }: TurnRhythm,
): number[] {
  let previous = flipAt + flipFor - flipStep;
  return back.map((incoming, index) => {
    const pair = Math.min(
      Math.max(0, front.length - 1),
      Math.floor((index * front.length) / back.length),
    );
    let clear = pair;
    front.forEach((outgoing, index) => {
      if (
        outgoing.left < incoming.right + 2 &&
        outgoing.right > incoming.left - 2 &&
        outgoing.top < incoming.bottom &&
        outgoing.bottom > incoming.top
      ) {
        clear = Math.max(clear, index);
      }
    });
    previous = Math.max(previous + flipStep, flipAt + clear * flipStep + flipFor);
    return previous;
  });
}
