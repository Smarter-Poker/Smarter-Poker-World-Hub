#!/usr/bin/env python3
"""Scenes for the /tools image headers (#SMARTERDESIGN), one per page.

Every /tools page that used to borrow another page's header art has its own
scene here, painted for that page's subject. The seal beside it is rendered by
scripts/design/render-training-seals.mjs (the `tool-*` entries).

Pipeline (the Trivia intro-art pipeline, scripts/trivia-art/, same model and
style block): Tongyi-MAI/Z-Image-Turbo (Apache-2.0) through mflux 0.19.2 (MIT)
on an Apple-silicon Mac, 9 steps, no quantisation. The model has no negative
conditioning, so prompts only name what should be there; naming a banned thing
primes it. Palette is black, steel, chrome and electric blue.

  python3 scripts/design/tool-header-scenes.py prompts <workdir>
      writes <workdir>/prompts/<slug>.txt
  mflux-generate-z-image-turbo --model z-image-turbo --prompt-file <workdir>/prompts/<slug>.txt \
      --seed <seed> --width 1280 --height 592 --metadata --output <workdir>/gen/<slug>-s<seed>.png
  python3 scripts/design/tool-header-scenes.py export <workdir> <repo-root>
      cuts public/images/smarterdesign/headers/tool-<slug>-scene.webp (1080x500)
      from the seed chosen in PICKS and writes docs/design/tool-header-art.manifest.json

Look at every picture before choosing its seed: no green, no yellow or gold, no
baby blue, no lettering, and the page's own subject plainly in view.
"""
import hashlib
import json
import os
import sys

STYLE = (
    "photoreal cinematic photograph, premium high-stakes casino realism, shot on a full-frame cinema camera "
    "with a prime lens, black-first composition set in a deep true-black environment. The whole palette is "
    "monochrome black, charcoal, graphite, brushed steel, polished chrome and cool silver-white, accented only by "
    "restrained deep electric cobalt blue light (#1e6fff). Materials: machined brushed steel, polished chrome, padded matte "
    "black leather with thin chrome trim, plain charcoal-black felt. Poker chips are only solid black, pure white-silver, "
    "or deep cobalt blue, each with white edge spots. Playing cards lie face down and show only a plain solid matte black "
    "back with a thin chrome border. Lighting: cool silver-white key light, restrained cobalt blue "
    "accents, deep shadows, high dynamic range, subtle film grain, sharp focus on the subject. Every surface is blank "
    "and unmarked. Very wide cinematic composition with real depth; the essential subject sits in the middle band of the "
    "frame, at the centre and right of centre, with calm dark environment around it and the left side of the frame "
    "falling away into darkness."
)

# slug -> what the scene shows. Keys match TOOL_HEADER_ART / TOOL_HEADER_ART_EXTRA.
SUBJECTS = {
    'satellite-calculator': "photograph of a row of five identical blank brushed steel tournament entry tickets standing upright in a slotted chrome holder on black felt, the nearest ticket lit by a narrow cool spotlight, and beside the holder several equal short stacks of black and cobalt blue poker chips lined up evenly, one stack for each ticket. Soft blue haze in the deep black background.",
    'late-reg-calculator': "photograph of a tall heavy brushed steel door standing half open at the end of a dark tournament hall, cobalt blue light spilling through the gap across a glossy black floor. Above the door hangs a round chrome wall clock with a plain black face, two slim silver hands and plain tick marks. In front of the door a single fresh stack of white-silver and blue poker chips waits on a small chrome pedestal.",
    'payout-calculator': "photograph of a long polished chrome cashier ledge on which seven stacks of poker chips stand in a straight row, each stack clearly shorter than the one before, from a very tall stack down to a single pair of chips, like a descending staircase. A thin line of cobalt blue light runs along the front edge of the ledge under the stacks. Deep black background with soft haze.",
    'chop-calculator': "photograph of a large pile of black, white-silver and cobalt blue poker chips on black felt divided cleanly into two equal halves by one thin straight line of cobalt blue light, with a clear dark gap along the line. A small polished chrome trophy cup stands exactly on the line between the two halves. Two empty black leather chairs face each other in the dark background.",
    'bubble-factor-calculator': "photograph of a large perfectly clear thin glass sphere, like a giant soap bubble, resting on a slim chrome ring stand on black felt, with a single stack of cobalt blue poker chips standing inside the sphere. Crisp silver highlights and a faint blue reflection curve across the glass. Outside the sphere several short black chip stacks stand in shadow.",
    'm-ratio-calculator': "photograph of an oval poker table seen from a low three-quarter angle, a thin oval ring of cobalt blue light inlaid in the black felt like an orbit track running past every seat. A small blank polished chrome puck sits on the ring with a short trail of blue light behind it. In the centre of the oval stands one medium stack of white-silver and blue chips, with a few single black chips laid out beside it in a short line.",
    'blind-structure-calculator': "photograph of five thick polished chrome blocks standing side by side on black felt like a rising bar chart, each block clearly taller than the block on its left. On the flat top of every block sit two stacks of poker chips side by side, one short and one twice as tall, and the stacks are bigger on each taller block. A thin line of cobalt blue light glows around the base of each block. Deep black background with soft haze.",
    'push-fold-calculator': "photograph at felt level of black felt crossed by one thin straight line of cobalt blue light. Behind the line two playing cards lie face down side by side. In front of the line, close to the camera and right of centre, one single very tall straight stack of black and cobalt blue poker chips stands upright in sharp focus under a hard cool spotlight, the whole stack moved past the line. The padded black leather table rail curves through the dark background.",
    'heads-up-push-fold-calculator': "photograph of a small narrow poker table with exactly two black leather chairs with chrome trim facing each other from opposite ends. On the black felt, one stack of cobalt blue chips has been pushed to the middle of the table and one stack of white-silver chips still sits in front of the far chair. A blank polished chrome dealer puck rests near the pushed stack. One cool spotlight from above, deep black room.",
    'blind-vs-blind-calculator': "macro photograph on black felt of two blank polished chrome discs facing each other, a small disc on the left and a larger disc on the right. In front of the small disc lies a single cobalt blue poker chip, and in front of the larger disc lie two cobalt blue chips stacked. A thin line of blue light runs between them. The other seats along the curved black leather rail are empty and dark.",
    'mystery-bounty-tracker': "photograph of a chrome wall rack holding three rows of sealed matte black envelopes with small round chrome clasps, all identical. One envelope in the middle row is pulled forward and half open, with bright cobalt blue light bursting out of it and a single blue poker chip rising from the opening. Deep black background, soft blue haze.",
    '3bet-calculator': "photograph at felt level of exactly three stacks of poker chips standing in a diagonal line across black felt, each just past a thin line of cobalt blue light: a small stack of four chips, a clearly bigger stack, and a third towering stack that dwarfs the other two, lit by a cool spotlight. Two face down playing cards lie in the soft foreground.",
    'iso-calculator': "photograph of a dark poker table where one hard cone of cool white light from above isolates a single short stack of white-silver chips at one seat, the lit circle on the black felt sharply edged. Across the table a tall stack of cobalt blue chips stands pushed forward toward the lit stack. Every other seat and chair is empty and sunk in darkness.",
    'outs-calculator': "photograph of a neat deck of face down playing cards lying squared on black felt, plain matte black backs with thin chrome borders. One single card is drawn halfway out of the middle of the deck toward the camera, and that one card glows bright cobalt blue along its edges, casting blue light on the felt. Beside the deck two cards lie face down side by side, and three more lie face down in a row above them. Deep black background.",
    'plo-outs-calculator': "photograph of exactly four playing cards standing upright side by side, face down, in a slotted polished chrome holder on black felt, each showing a plain matte black back with a thin chrome border. On the felt in front of them five empty card-shaped outlines drawn in thin cobalt blue light lie in a row. A deck of face down cards rests to one side.",
    'who-wins-calculator': "photograph of a polished chrome judge's gavel resting on a round black sounding block in the middle of black felt. On the left of the gavel lie two face down playing cards and on the right lie two more face down playing cards, the pair on the right lit by a rim of cobalt blue light. A pile of mixed black and blue chips sits behind the gavel.",
    'multiway-all-in-calculator': "photograph from a high three-quarter angle of a round black felt poker table where four tall stacks of poker chips, two cobalt blue, one black and one white-silver, have been pushed in from four different seats and now meet in the centre of the table inside a ring of blue light. Four pairs of face down cards lie at the four seats.",
    'pot-odds-calculator': "photograph at felt level of a big loose mound of black, white-silver and cobalt blue poker chips inside a thin ring of blue light on black felt. In the foreground, outside the ring and right of centre, stands one small neat stack of four blue chips in sharp focus, small against the mound behind it. Cool spotlight, deep black background.",
    'board-texture-analyzer': "photograph of exactly five playing cards lying face down in a straight row on black felt, plain matte black backs with thin chrome borders. A slim polished chrome scanner bar on two chrome posts spans the row and sweeps a thin fan of cobalt blue light down across the cards, the light catching the weave of the felt and the card edges.",
    'side-pot-calculator': "photograph from a three-quarter angle of three separate piles of poker chips on black felt, each enclosed in its own thin ring of cobalt blue light: one large pile in the centre and two smaller piles to its right, clearly apart from one another. Cool silver key light, padded black leather rail in the dark background.",
    'plo-bet-calculator': "photograph at felt level of exactly four face down playing cards lying in a neat overlapping row in the foreground on black felt. Behind them a wide stack of chips sits inside a ring of blue light, and beside it stand three bet stacks of cobalt blue chips in a row of rising height, the tallest exactly as tall as the stack in the ring.",
    'straddle-calculator': "photograph along the padded black leather rail of a poker table: on the black felt three posted bets sit in a row in front of three neighbouring seats, a single cobalt blue chip, then a stack of two, then a taller stack of four, each a little further along the rail. A blank polished chrome dealer puck rests before the first bet. Shallow depth of field.",
    'variance-calculator': "photograph of a long row of chip stacks standing shoulder to shoulder on a glossy black surface, their heights jumping sharply up and down, very tall beside very short, like a jagged heartbeat line. A thin line of cobalt blue light zigzags from top to top across all the stacks. Crisp reflections in the black surface.",
    'winrate-confidence-calculator': "photograph of a horizontal brushed steel rail mounted above black felt, with two tall polished chrome bracket posts standing on it some distance apart. Between the two posts the rail glows with a band of cobalt blue light, and exactly in the middle of the glowing band rests one polished chrome sphere. Short stacks of black chips stand on the felt below.",
    'poker-winrate-calculator': "photograph of a long row of chip stacks standing on a glossy black surface, each stack a little taller than the one on its left, climbing steadily from a short stack on the left to a tall stack on the right. A single thin line of cobalt blue light rises smoothly from lower left to upper right, touching the top of every stack like a rising profit graph. Crisp reflections in the black surface, deep black background.",
    'shot-taking-calculator': "photograph of two poker tables on two levels joined by a short flight of polished chrome steps. The lower table in the foreground is dim and holds a few short stacks of black chips. The higher table behind it is lit by a cone of cobalt blue light and holds tall stacks of blue and white-silver chips. One stack of blue chips sits halfway up the steps.",
    'promo-ev-calculator': "photograph of a tall polished chrome prize wheel standing on a black pedestal, its face divided into plain wedges of matte black, cobalt blue and silver, with chrome pegs around the rim and a chrome pointer at the top. A spill of blue and white-silver poker chips lies at its base. Deep black hall.",
    'session-planner': "photograph of a dark marble desk: a closed black leather planner with a chrome clasp lies square in the middle, a chrome fountain pen across its cover. Beside it stands a small round chrome desk clock with a plain black face and two slim silver hands, and a chrome rack of cobalt blue and white-silver chips. Cool lamp light from above.",
    'table-selection-calculator': "photograph from a high angle of a dark poker room with several separate oval poker tables with plain black felt, spaced well apart across a black floor, each with black chairs, all in deep shadow. One table right of centre stands in a hard cone of cool white light from above, with a thin ring of cobalt blue light glowing on the floor around it.",
    'mtt-grind-planner': "photograph looking down a dark tournament hall at many separate small round poker tables set out in three long parallel rows that recede to a vanishing point. Every table is lit from above by its own narrow cone of cool light and holds one stack of cobalt blue chips. A thin line of blue light runs along the glossy black floor between the rows.",
    'home-game-kit': "photograph of an open brushed aluminium poker chip case on a dark wooden kitchen table, the case lined in black and filled with long rows of black, white-silver and cobalt blue chips. In front of the case sit two decks of face down playing cards and a blank polished chrome dealer puck. Warm room dark behind, cool key light on the case.",
    'shot-clock': "macro photograph of a thick round polished chrome table timer, shaped like a large puck, resting on black felt. Around its rim runs a ring of small cobalt blue light segments, three quarters of them lit and the last quarter dark. Its top is a plain black glass disc. Two face down playing cards and a short stack of chips lie beside it.",
    'mixed-game-placards': "photograph of five thick rectangular plaques of plain matte black acrylic with polished chrome frames standing upright in a row in a slotted chrome holder on black felt, like game markers at a card table. The middle plaque is pulled forward and edge lit with cobalt blue light. A blank chrome dealer puck sits beside the holder.",
    'tools': "photograph of an open black steel tool chest on a dark workbench, its tray lined in black felt and holding gleaming chrome precision instruments laid out in a neat row: a plain steel caliper, a small chrome balance scale, a chrome hourglass and a set of plain steel rods. Stacks of cobalt blue and black poker chips stand on the bench beside the chest.",
    'embeds': "photograph of a large dark glass panel standing upright in a polished chrome frame on a black desk. A smaller square glass tile glowing plain cobalt blue is being slotted into a matching square opening in the middle of the large panel, half way in, like a module clicking into place. A chrome cable runs from the frame across the desk.",
    'format-quiz': "photograph of a polished chrome signpost standing where three paths of cobalt blue light split apart on a glossy black floor. The post carries three plain blank chrome arrow plates pointing three different ways. Far along each path, in the darkness, a different poker table waits: a small one, an oval one and a long row of tables.",
    'poker-iq-test': "photograph of a polished chrome sculpture of a human brain on a round black pedestal, its folds catching crisp silver highlights, with thin lines of cobalt blue light running along the grooves. Around the base of the pedestal on black felt stand short stacks of blue and black poker chips.",
    'push-fold-spot': "photograph of an empty oval poker table in a dark room where one narrow vertical beam of cobalt blue light drops from above onto a single seat position, marking it. In the beam on the black felt sits one very short stack of five white-silver chips and two face down cards. All the other seats are dark.",
    'plo-matchup': "photograph from above at a slight angle of black felt divided down the middle by one thin straight line of cobalt blue light. On the left of the line four face down playing cards are laid out as a neat two by two square. On the right of the line four more face down playing cards are laid out as a matching two by two square. The cards show plain matte black backs with thin chrome borders. A small pile of chips sits on the line between the two squares.",
}

# slug -> the seed whose picture was looked at and chosen. `export` refuses a slug with no pick.
PICKS = {
    'satellite-calculator': 5101,
    'late-reg-calculator': 5101,
    'payout-calculator': 5101,
    'chop-calculator': 5101,
    'bubble-factor-calculator': 5101,
    'm-ratio-calculator': 5101,
    'blind-structure-calculator': 5202,
    'push-fold-calculator': 5202,
    'heads-up-push-fold-calculator': 5101,
    'blind-vs-blind-calculator': 5101,
    'mystery-bounty-tracker': 5101,
    '3bet-calculator': 5101,
    'iso-calculator': 5101,
    'outs-calculator': 5303,
    'plo-outs-calculator': 5101,
    'who-wins-calculator': 5101,
    'multiway-all-in-calculator': 5101,
    'pot-odds-calculator': 5101,
    'board-texture-analyzer': 5101,
    'side-pot-calculator': 5101,
    'plo-bet-calculator': 5101,
    'straddle-calculator': 5101,
    'variance-calculator': 5101,
    'winrate-confidence-calculator': 5101,
    'poker-winrate-calculator': 5202,
    'shot-taking-calculator': 5101,
    'promo-ev-calculator': 5101,
    'session-planner': 5101,
    'table-selection-calculator': 5303,
    'mtt-grind-planner': 5202,
    'home-game-kit': 5101,
    'shot-clock': 5101,
    'mixed-game-placards': 5101,
    'tools': 5202,
    'embeds': 5101,
    'format-quiz': 5101,
    'poker-iq-test': 5101,
    'push-fold-spot': 5101,
    'plo-matchup': 5505,
}

# Same limits as __tests__/tool-header-art-is-its-own.law.test.mjs. Measured on
# 2026-12-18: clean black, chrome and cobalt art reads 0 green_yellow, and the
# older scenes with gold chip stacks read 0.0036 to 0.0064. Chrome glints under
# blue light read up to 0.01 baby_blue; a baby blue surface is many times that.
BANNED_COLOUR_MAX_SHARE = {'green_yellow': 0.0015, 'baby_blue': 0.03}

MODEL = {
    'model': 'Tongyi-MAI/Z-Image-Turbo', 'model_licence': 'Apache-2.0',
    'runner': 'mflux 0.19.2 (MIT), Apple M3 Ultra, 9 steps, no quantisation',
}


def prompt_for(slug):
    return f"Subject: {SUBJECTS[slug]}\n\nStyle: {STYLE}\n"


def write_prompts(work):
    os.makedirs(os.path.join(work, 'prompts'), exist_ok=True)
    for slug in SUBJECTS:
        with open(os.path.join(work, 'prompts', f'{slug}.txt'), 'w') as f:
            f.write(prompt_for(slug))
    print(f'{len(SUBJECTS)} prompts written')


def palette(im):
    """Share of the picture that reads as a colour the site does not use.

    green_yellow: any clearly coloured pixel from yellow through green
    (hue 35-165 degrees), which is where felt green, gold and amber land.
    baby_blue: a bright, washed-out light blue (hue 170-225 degrees, low
    saturation, high brightness and visibly tinted). Chrome highlights are near
    neutral and cobalt light is saturated, so neither counts.
    """
    hsv = im.convert('RGB').resize((270, 125)).convert('HSV')
    total = green_yellow = baby_blue = 0
    for h, s, v in hsv.getdata():
        total += 1
        hue, sat, val = h * 360 / 255, s / 255, v / 255
        if 35 <= hue <= 165 and sat >= 0.30 and val >= 0.22:
            green_yellow += 1
        elif 170 <= hue <= 225 and 0.22 <= sat <= 0.50 and val >= 0.85:
            baby_blue += 1
    return {'green_yellow': round(green_yellow / total, 5), 'baby_blue': round(baby_blue / total, 5)}


def record(path, extra=None):
    from PIL import Image
    data = open(path, 'rb').read()
    out = {'file': os.path.basename(path), 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
           'palette': palette(Image.open(path))}
    out.update(extra or {})
    return out


def export(work, repo):
    from PIL import Image
    out_dir = os.path.join(repo, 'public/images/smarterdesign/headers')
    missing = [s for s in SUBJECTS if s not in PICKS]
    if missing:
        sys.exit('no chosen seed for: ' + ', '.join(missing))
    scenes, seals = {}, {}
    manifest_path = os.path.join(repo, 'docs/design/tool-header-art.manifest.json')
    previous = json.load(open(manifest_path)).get('scenes', {}) if os.path.exists(manifest_path) else {}
    for slug in SUBJECTS:
        seed = PICKS[slug]
        out = os.path.join(out_dir, f'tool-{slug}-scene.webp')
        src = os.path.join(work, 'gen', f'{slug}-s{seed}.png')
        painted = None
        if os.path.exists(src):
            im = Image.open(src).convert('RGB')
            w, h = im.size
            painted = f'{w}x{h}'
            # The picture must have been painted from the subject written above,
            # not from an earlier wording: mflux records the prompt it used.
            meta = src[:-4] + '.metadata.json'
            if os.path.exists(meta) and json.load(open(meta)).get('prompt', '').strip() != prompt_for(slug).strip():
                sys.exit(f'{slug}: seed {seed} was painted from a different prompt than the one in SUBJECTS')
            ch = min(h, round(w / 2.16))
            top = (h - ch) // 2
            im.crop((0, top, w, top + ch)).resize((1080, 500), Image.LANCZOS).save(out, quality=86, method=6)
        elif not os.path.exists(out):
            sys.exit(f'{slug}: neither {src} nor the exported scene exists')
        if painted is None:  # re-measuring without the workdir: keep what was recorded
            painted = previous.get(slug, {}).get('painted')
        scenes[slug] = record(out, {'seed': seed, 'painted': painted,
                                    'prompt_sha256': hashlib.sha256(prompt_for(slug).encode()).hexdigest()})
        # The seal is rendered by scripts/design/render-training-seals.mjs; it is
        # measured and pinned here so both pictures of a header are checked.
        seals[slug] = record(os.path.join(out_dir, f'tool-{slug}-seal.webp'))
    over = [f"{r['file']} {r['palette']}" for r in list(scenes.values()) + list(seals.values())
            if any(r['palette'][c] > limit for c, limit in BANNED_COLOUR_MAX_SHARE.items())]
    if over:
        sys.exit('banned colour in:\n  ' + '\n  '.join(over))
    manifest = {'generator': 'scripts/design/tool-header-scenes.py', **MODEL, 'scenes': scenes, 'seals': seals}
    with open(manifest_path, 'w') as f:
        json.dump(manifest, f, indent=2, sort_keys=True)
        f.write('\n')
    print(f'{len(scenes)} scenes and {len(seals)} seals recorded')


if __name__ == '__main__':
    if len(sys.argv) >= 3 and sys.argv[1] == 'prompts':
        write_prompts(sys.argv[2])
    elif len(sys.argv) >= 4 and sys.argv[1] == 'export':
        export(sys.argv[2], sys.argv[3])
    else:
        sys.exit(__doc__)
