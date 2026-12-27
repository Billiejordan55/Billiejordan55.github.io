// Everything that can be clicked in each place, where it is, and what she makes of it. web/react.js turns a click into what she does.
// boxes: the shapes inside [min x, max x, min y, max y, min z, max z], in metres, belong to it. Where boxes overlap, the smallest wins. Keep them in step with room/build.py, places/beach.py and places/cafe.py.
// solid: the whole box counts as a hit, for thin or glowing things. balls: [x, y, z, radius], the same for crowns of leaves.
// what: how it is put to her. lines: said when she has none of her own ready. moves: one is picked. start: an activity. sit: ids of seats in renderer/floor.js. floor: they walk there as well.
import { ROOMS } from './touchables-rooms.js';
const HOME = [
  { id: 'window', what: 'the rainy city outside the big window', solid: [[-3.3, 3.0, 0.27, 2.73, -3.64, -3.56]], boxes: [[-4, 4, 0, 0.25, -3.7, -3.3]], start: 'window' },
  { id: 'curtain', what: 'the long curtains by the window', boxes: [[2.95, 4, 0, 2.8, -3.55, -3.12], [-4, -3.28, 0, 2.8, -3.55, -3.12]], moves: ['shrug', 'look_around'], lines: ['I never close them. The rain’s too good.', 'Careful, they’re older than they look.', 'You’re not hiding someone behind there, are you?'] },
  { id: 'neon', what: 'the pink neon sign on the wall, which flickers when touched', solid: [[3.86, 4.0, 1.1, 2.5, -1.62, -0.68]], flicker: true, moves: ['gasp', 'giggle', 'tilt_head'], lines: ['It does that. I’ve stopped worrying about it.', 'Pink makes everything look like a film.', 'If it goes out, you’re climbing up to fix it.'] },
  { id: 'ring', what: 'the round amber light on the wall, a circle with a gap in it', solid: [[-4, -3.8, 1.12, 2.12, -1.5, -0.5]], flicker: true, moves: ['open_hands', 'think'], lines: ['My indoor moon. It never sets.', 'I like that it isn’t quite closed.', 'Everything looks better in amber.'] },
  { id: 'slats', what: 'the wall of walnut slats', boxes: [[-4, -3.86, 0, 2.95, -3.2, 1.8]], moves: ['nod', 'shrug'], lines: ['I counted the slats once. Slow night.', 'It makes the room sound warmer. Listen.'] },
  { id: 'cabinet', what: 'the low cabinet along the wall', boxes: [[-3.97, -3.4, 0, 0.64, -2.3, 0.5]], moves: ['shake_head', 'face_smug', 'giggle'], lines: ['Nothing in there but records and chargers for phones I don’t have.', 'Don’t open it. Things fall out.', 'That’s where I put things I’ll sort out later.'] },
  { id: 'vase', what: 'the vase with three dry twigs in it', boxes: [[-3.85, -3.48, 0.61, 1.5, -0.02, 0.27]], moves: ['shrug', 'hand_on_heart'], lines: ['They’re twigs. I like them. Don’t judge.', 'The only plant I’ve never managed to kill.'] },
  { id: 'stack', what: 'the stack of books on the cabinet', boxes: [[-3.86, -3.48, 0.61, 0.75, -0.66, -0.24]], start: 'read' },
  { id: 'ornament', what: 'the little brass ball on top of the books', boxes: [[-3.78, -3.6, 0.745, 0.87, -0.54, -0.36]], moves: ['think', 'raise_eyebrow'], lines: ['It’s a paperweight. Or a very small planet.', 'It rolls off every time a train goes by.'] },
  { id: 'record', what: 'the record player', boxes: [[-3.9, -3.45, 0.61, 0.76, -1.98, -1.52]], record: true },
  { id: 'globe', what: 'the round glowing lamp on the cabinet', solid: [[-3.82, -3.58, 0.62, 0.86, -1.32, -1.08]], moves: ['face_warm', 'hands_together'], lines: ['That one stays on all night. I like the company.', 'Warm, isn’t it? Hold your hands near it.'] },
  { id: 'shelves', what: 'the bookshelves', boxes: [[3.6, 4, 0, 2.55, -0.02, 2.42]], start: 'read' },
  { id: 'armchair', what: 'the reading chair in the corner', boxes: [[2.2, 3.35, 0, 0.88, -1.35, -0.15]], sit: ['armchair'], moves: ['invite', 'nod'], lines: ['Best seat in the place. Don’t tell the sofa.', 'Go on, it’s comfier than it looks.', 'That’s my reading chair. You can borrow it.'] },
  { id: 'sofa', what: 'the sofa', boxes: [[-1.25, 1.25, 0, 0.9, -2.95, -1.8]], sit: ['sofa-left', 'sofa-right'], join: true, moves: ['sit'], lines: ['Good idea. Budge up.', 'Finally. My feet were giving up.', 'Sit. Stay a while.'] },
  { id: 'cushion', what: 'one of the sofa cushions', boxes: [[-1.03, -0.53, 0.47, 0.86, -2.47, -2.12], [0.56, 1.04, 0.47, 0.82, -2.47, -2.12]], moves: ['giggle', 'face_playful'], lines: ['Are you starting a pillow fight? Because I’d win.', 'I’ve fallen asleep on that one more than on my bed.', 'Put it back how it was. It has a system.'] },
  { id: 'lamp', what: 'the floor lamp next to the sofa', solid: [[1.44, 1.8, 1.2, 1.6, -2.79, -2.41]], boxes: [[1.44, 1.8, 0, 1.25, -2.79, -2.41]], moves: ['face_warm', 'shrug'], lines: ['Leave that one on. It’s the only light that flatters everyone.', 'I found it on the street. It just needed a bulb.'] },
  { id: 'side-table', what: 'the little side table', boxes: [[-1.88, -1.32, 0, 0.47, -2.72, -2.18]], moves: ['shrug', 'think'], lines: ['It wobbles. There’s a folded ticket under one side.', 'It’s mostly for cups.'] },
  { id: 'cup', what: 'the cup on the side table', boxes: [[-1.6, -1.46, 0.455, 0.57, -2.48, -2.32]], moves: ['face_cringing', 'giggle'], lines: ['That’s been there since this morning. Don’t drink it.', 'Cold by now. Want a fresh one?'] },
  { id: 'side-book', what: 'the book on the side table', boxes: [[-1.82, -1.54, 0.452, 0.5, -2.68, -2.34]], start: 'read' },
  { id: 'low-table', what: 'the low table', boxes: [[-2.92, -2.18, 0, 0.349, 0.3, 1.5]], moves: ['shrug', 'nod'], lines: ['Mind your shins. Everyone finds it once.', 'It’s seen a lot of takeaway.'] },
  { id: 'art-books', what: 'the two picture books on the low table', boxes: [[-2.72, -2.28, 0.346, 0.42, 0.95, 1.36]], moves: ['think', 'face_curious'], lines: ['One’s about bridges. I got further than I expected.', 'They’re there so I look clever.'] },
  { id: 'bowl', what: 'the empty bowl on the low table', boxes: [[-2.74, -2.5, 0.346, 0.43, 0.58, 0.82]], moves: ['shrug', 'face_guilty'], lines: ['There were sweets in there. Past tense.', 'It’s waiting for snacks. So am I.'] },
  { id: 'plant', what: 'one of the big plants', boxes: [[-3.45, -2.0, 0, 2.3, -3.5, -2.0], [2.7, 4, 0, 1.9, -3.5, -2.1]], start: 'plants' },
  { id: 'cupboards', what: 'the kitchen cupboards', boxes: [[-3.85, 0.35, 1.56, 2.4, 4.3, 4.8], [-3.85, 0.35, 0, 0.89, 4.05, 4.8]], moves: ['face_guilty', 'shrug', 'giggle'], lines: ['Mugs, noodles, more mugs. That’s the whole tour.', 'Top left is the biscuit cupboard. You didn’t hear it from me.', 'One of those doors sticks. It’s never the same one.'] },
  { id: 'counter', what: 'the kitchen counter', boxes: [[-3.85, 0.35, 0.885, 0.955, 4.05, 4.8]], moves: ['nod', 'think'], lines: ['Clean, for once. I had warning.', 'Hungry? We could make something.'] },
  { id: 'tap', what: 'the kitchen tap', boxes: [[-2.36, -2.24, 0.945, 1.5, 4.25, 4.66]], moves: ['hands_together', 'face_annoyed'], lines: ['It drips when it’s cold. I’ve named it.', 'Turn it left. No, the other left.'] },
  { id: 'jar', what: 'the brass jar on the counter', boxes: [[-0.83, -0.57, 0.945, 1.13, 4.36, 4.64]], moves: ['shake_head', 'face_playful'], lines: ['Coffee beans. Guard them with your life.', 'It’s nearly empty. That’s an emergency.'] },
  { id: 'cups', what: 'the row of small cups', boxes: [[-1.28, -0.88, 0.945, 1.06, 4.5, 4.7]], start: 'tea' },
  { id: 'board', what: 'the chopping board leaning on the wall', boxes: [[-3.42, -2.98, 0.945, 1.42, 4.5, 4.8]], moves: ['shrug', 'face_proud'], lines: ['That board has survived a lot of onions.', 'I chop, you stir. Deal?'] },
  { id: 'ceiling', what: 'the ceiling', boxes: [[-8.4, 8.8, 2.82, 3.3, -3.8, 8.8]], moves: ['look_up', 'shrug'], lines: ['Someone upstairs tap-dances. I’m nearly sure.', 'What? Is there a spider? Don’t tell me if there’s a spider.'] },
  ...ROOMS,
];
// Things that have a shape of their own in the scene, by the name of the object they are part of.
export const THINGS = {
  ...Object.fromEntries(['pot', 'hers', 'yours'].map(n => [n, { id: 'tea', what: 'the teapot and mugs', start: 'tea' }])),
  ...Object.fromEntries(['hob', 'pan', 'bowl', 'spoon'].map(n => [n, { id: 'cook', what: 'the pan', start: 'cook' }])),
  can: { id: 'can', what: 'the watering can', start: 'plants' }, easel: { id: 'easel', what: 'the easel', start: 'draw' }, pencil: { id: 'easel', what: 'the easel', start: 'draw' },
};
// Bought in the store. Some have no solid shape, so they get a box here.
export const PIECES = {
  string_lights: { what: 'the string lights along the window', solid: [[-3.25, 3.05, 2.36, 2.74, -3.2, -3.08]], moves: ['face_delighted', 'hands_together'], lines: ['They make it feel like a holiday in here.', 'It took me an hour to untangle those.'] },
  lanterns: { what: 'the red paper lanterns', moves: ['face_warm', 'look_up'], lines: ['They sway when the door opens. I love that.', 'Good luck, apparently. So far, so good.'] },
  name_sign: { what: 'the neon sign with your own name on it', solid: [[-2.0, -0.3, 1.8, 2.32, -3.06, -2.98]], moves: ['face_shy', 'giggle', 'face_proud'], lines: ['You put my name in lights. I’m still not over it.', 'Subtle, isn’t it?', 'In case I forget who lives here.'] },
  fish_tank: { what: 'the fish tank', moves: ['wave_small', 'crouch', 'face_curious'], lines: ['Don’t tap the glass, they gossip about you.', 'The white one is in charge.', 'Hello, you lot. Look, we have a visitor.'] },
  telescope: { what: 'the brass telescope', moves: ['think', 'look_up'], lines: ['Too cloudy tonight. We could spy on the city instead.', 'I found the moon with it once. Mostly it’s other people’s kitchens.'] },
  arcade: { what: 'the arcade machine', moves: ['cheer', 'flex', 'face_smug'], lines: ['I have the high score. All ten of them.', 'It only takes coins from 1987.', 'Loser makes the tea.'] },
  blossom_tree: { what: 'the little blossom tree', moves: ['hand_on_heart', 'face_dreamy'], lines: ['It’s tiny and perfect. Don’t breathe on it.', 'It’s been dropping petals in the biscuits.'] },
  disco_ball: { what: 'the mirror ball', moves: ['dance_silly', 'spin', 'disco'], lines: ['You can’t point at that and expect me to stand still.', 'Fine. One song.'] },
  holo_planet: { what: 'the hologram planet', solid: [[-2.62, -1.88, 0.75, 1.6, -1.32, -0.58]], moves: ['point_at_viewer', 'face_amazed', 'think'], lines: ['Pick a spot. That’s where we’re going one day.', 'It has rings. I’m a bit jealous.', 'Your hand goes right through it. Try.'] },
  robot_vacuum: { what: 'the robot vacuum', moves: ['wave_small', 'step_back', 'giggle'], lines: ['Leave him alone, he’s working.', 'He only bumps into people he likes.', 'Ruby’s still deciding if he’s a friend.'] },
};
const palm = (x, z, h, lx, lz) => ({ box: [Math.min(x, x + lx) - 0.35, Math.max(x, x + lx) + 0.35, -1.5, h + 0.6, Math.min(z, z + lz) - 0.35, Math.max(z, z + lz) + 0.35], ball: [x + lx, h - 0.1, z + lz, 1.7] });
const PALMS = [[-5.1, -3.0, 6.4, 1.5, -0.5], [-6.3, -1.9, 7.6, 0.5, -1.4], [6.5, -2.9, 5.8, -1.6, -0.4], [8.8, 6.6, 7.4, -0.9, 0.6], [-9.2, 6.0, 8.0, 0.8, -0.6]].map(p => palm(...p));
const BEACH = [
  { id: 'log', what: 'the big driftwood log you two sit on', boxes: [[-1.75, 1.65, 0, 1.15, -3.05, -1.85]], sit: ['log-left', 'log-right'], join: true, moves: ['sit'], lines: ['Front row seats. Come on.', 'Mind the splinters.', 'This log has the best view in the world.'] },
  { id: 'short-log', what: 'the log across the fire', boxes: [[2.5, 3.6, 0, 0.62, -1.25, 0.72]], sit: ['short-log'], moves: ['nod', 'invite'], lines: ['Warm side of the fire. Good choice.', 'Sit there and the smoke will follow you. It always does.'] },
  { id: 'old-log', what: 'a half-buried piece of driftwood', boxes: [[-3.6, -1.7, 0, 0.36, 2.5, 3.55]], moves: ['think', 'shrug'], lines: ['I wonder how far that floated to get here.', 'It looks a bit like a crocodile. Tell me it doesn’t.'] },
  { id: 'fire', what: 'the campfire', boxes: [[1.38, 2.52, -0.05, 0.5, -1.32, -0.18]], solid: [[1.7, 2.2, 0.05, 0.62, -1.0, -0.5]], moves: ['hands_together', 'shiver', 'face_warm'], lines: ['Careful. Pretty, but it bites.', 'If only we’d brought marshmallows.', 'I could watch that for hours.'] },
  { id: 'firewood', what: 'the pile of firewood', boxes: [[3.35, 4.3, 0, 0.32, -1.65, -0.95]], moves: ['flex', 'nod'], lines: ['I carried all of that. Well, most of it.', 'Throw one on if it burns low.'] },
  { id: 'blanket', what: 'the picnic blanket', boxes: [[-3.5, -1.0, -0.02, 0.08, -1.45, 0.95]], floor: true, moves: ['invite', 'face_content'], lines: ['Shoes off if you’re stepping on it.', 'There’s room for two. Three with Ruby.'] },
  { id: 'basket', what: 'the picnic basket', boxes: [[-3.25, -2.58, 0.03, 0.5, -0.75, -0.05]], moves: ['face_guilty', 'giggle'], lines: ['Sandwiches. I may have started without you.', 'Ruby’s been staring at that all evening.'] },
  { id: 'fruit', what: 'the plate of fruit', boxes: [[-2.24, -1.92, 0.03, 0.17, -0.89, -0.56]], moves: ['nod', 'invite'], lines: ['Take the red one. It’s the sweetest.', 'There’s sand on at least one of those.'] },
  { id: 'lantern', what: 'the brass lantern', boxes: [[-1.79, -1.5, 0, 0.37, -1.13, -0.82]], moves: ['face_warm', 'hand_on_heart'], lines: ['For when the sun finally gives up.', 'It’s been to more beaches than I have.'] },
  { id: 'surfboard', what: 'the surfboard standing in the sand', boxes: [[-4.15, -3.35, -0.4, 1.95, -3.05, -2.5]], moves: ['shake_head', 'laugh', 'flex'], lines: ['I stood up on it once. For a whole second.', 'You first. I’ll film it.', 'The sea has seen me fall enough.'] },
  { id: 'rocks', what: 'the rocks at the water’s edge', boxes: [[-10.4, -5.4, -1.5, 2, -7.7, -4.4], [6.3, 7.9, -1, 0.9, 4.3, 5.9], [8.4, 11, -1.5, 1.2, -7.8, -5.6]], moves: ['point_at_viewer', 'think'], lines: ['There are crabs under there. Tiny, furious crabs.', 'Slippery. Ask me how I know.'] },
  { id: 'palm', what: 'the palm trees', boxes: PALMS.map(p => p.box), balls: PALMS.map(p => p.ball), moves: ['look_up', 'face_content'], lines: ['Don’t stand right under the coconuts.', 'Listen to the leaves. It sounds like rain, but nicer.'] },
  { id: 'sea', what: 'the sea', moves: ['face_dreamy', 'open_hands', 'stretch'], lines: ['It never says the same thing twice.', 'Too cold for me. You go, I’ll cheer.', 'Smell that? Salt and nothing to do.'] },
  { id: 'sun', what: 'the setting sun', moves: ['face_dreamy', 'hand_on_heart'], lines: ['Wait for it. This is the good part.', 'I’d stop it right there if I could.'] },
  { id: 'sky', what: 'the evening sky', moves: ['look_up', 'face_amazed'], lines: ['Look at those colours. Nobody would believe a painting of it.', 'First star gets a wish. I’m watching.'] },
];
const CHAIRS = [[-3.35, -1.1], [3.55, 1.2], [-3.3, 2.3]];
const CAFE = [
  { id: 'bench', what: 'the cushioned bench', boxes: [[-1.3, 1.3, 0, 0.98, -2.8, -1.8]], sit: ['bench-left', 'bench-right'], join: true, moves: ['sit'], lines: ['Our spot. Come on.', 'I saved you a seat. Obviously.', 'Good. I didn’t want to stand all night.'] },
  { id: 'wicker', what: 'the wicker chair', boxes: [[2.2, 3.25, 0, 0.98, -1.25, -0.2]], sit: ['wicker'], moves: ['nod', 'invite'], lines: ['It creaks, but in a charming way.', 'Sit there and I can see your face properly.'] },
  { id: 'side-table', what: 'the small marble table by the bench', boxes: [[1.25, 1.96, 0, 0.56, -2.48, -1.78]], moves: ['nod', 'shrug'], lines: ['Real marble. I checked. I’m that person.', 'Just big enough for two cups. That’s all you need.'] },
  { id: 'coffees', what: 'the two cups of coffee waiting for you both', boxes: [[1.41, 1.86, 0.555, 0.65, -2.27, -1.93]], moves: ['face_delighted', 'hands_together'], lines: ['Yours is the one on the left. I took a tiny sip. Quality control.', 'Drink it while it’s hot.', 'They do the little hearts in the foam here.'] },
  { id: 'candle', what: 'a candle', boxes: [[1.57, 1.69, 0.555, 0.7, -2.35, -2.21], [-3.37, -3.23, 0.725, 0.86, -1.21, -1.07], [3.53, 3.67, 0.725, 0.86, 1.09, 1.23], [-3.32, -3.18, 0.725, 0.86, 2.19, 2.33], [0.28, 0.42, 1.07, 1.2, 4.29, 4.43]], moves: ['hands_together', 'face_warm'], lines: ['Don’t blow it out. It’s doing its best.', 'Candlelight. Very smooth of them.'] },
  { id: 'someones-cup', what: 'a cup someone left on another table', boxes: [[-3.6, -3.4, 0.725, 0.81, -1.12, -0.92], [3.58, 3.79, 0.725, 0.81, 1.22, 1.43], [3.32, 3.52, 0.725, 0.77, 0.95, 1.15], [-1.2, -1.0, 1.07, 1.15, 4.26, 4.46]], moves: ['shrug', 'look_around'], lines: ['Someone left in a hurry. I like to imagine why.', 'Not ours. Tempting, though.'] },
  { id: 'table', what: 'one of the other tables', boxes: CHAIRS.map(([x, z]) => [x - 0.95, x + 0.95, 0, 0.96, z - 0.95, z + 0.95]), moves: ['look_around', 'shrug'], lines: ['We’ve got the whole place to ourselves. I didn’t arrange that. Maybe.', 'I like ours better.'] },
  { id: 'lavender', what: 'the lavender along the railing', solid: [[-4.95, -2.55, 0.42, 0.86, -4.02, -3.55], [2.55, 4.95, 0.42, 0.86, -4.02, -3.55]], boxes: [[-5, -2.5, 0, 0.5, -4.02, -3.5], [2.5, 5, 0, 0.5, -4.02, -3.5]], moves: ['face_dreamy', 'hand_on_heart'], lines: ['Run your hand through it. Then smell your hand.', 'It’s supposed to be calming. Do I seem calm?'] },
  { id: 'hedge', what: 'the clipped green plants', solid: [[-1.35, 1.35, 0.42, 0.8, -4.02, -3.55], [-5.1, -4.66, 0.4, 0.82, -2.9, -1.1], [4.66, 5.1, 0.4, 0.82, 0.1, 1.9]], boxes: [[-1.4, 1.4, 0, 0.5, -4.02, -3.5], [-5.15, -4.6, 0, 0.5, -2.95, -1.05], [4.6, 5.15, 0, 0.5, 0.05, 1.95]], moves: ['nod', 'raise_eyebrow'], lines: ['Somebody trims those with nail scissors, I swear.', 'Mine at home are wilder. Like me.'] },
  { id: 'olive', what: 'one of the potted olive trees', boxes: [[-5.15, -3.6, 0, 2.9, -3.9, -2.4], [3.6, 5.2, 0, 3, -3.9, -2.3], [-5.15, -3.7, 0, 2.95, 3.2, 4.7], [3.8, 5.2, 0, 2.8, 2.3, 3.7]], balls: [[-4.45, 2.15, -3.15, 0.75], [4.45, 2.25, -3.1, 0.75], [-4.5, 2.2, 3.9, 0.75], [4.55, 2.1, 3.0, 0.75]], moves: ['think', 'face_curious'], lines: ['An olive tree on a roof. Optimistic. I like it.', 'Do you think anyone’s ever eaten one?'] },
  { id: 'bar', what: 'the bar', boxes: [[-3.15, 1.15, 0, 1.08, 4.0, 5.3]], moves: ['beckon', 'invite'], lines: ['Nobody’s behind it. We could run the place.', 'I’d ask what you’re having, but it’s always the same.'] },
  { id: 'machine', what: 'the big steel coffee machine', boxes: [[-2.5, -1.7, 1.066, 1.6, 4.05, 4.85]], moves: ['step_back', 'face_amazed', 'giggle'], lines: ['It sounds like a small train. In a good way.', 'I’d need a licence to work that thing.'] },
  { id: 'bottles', what: 'the shelves of bottles', boxes: [[-3, 1, 1.4, 2.65, 4.98, 5.32]], moves: ['think', 'raise_eyebrow'], lines: ['I only recognise the lemonade.', 'Imagine having to dust all those.'] },
  { id: 'oranges', what: 'the bowl of oranges', boxes: [[-0.62, -0.18, 1.066, 1.18, 4.2, 4.64]], moves: ['face_playful', 'shrug'], lines: ['I can juggle those. Two of them. Briefly.', 'Are they real? I’ve never dared to check.'] },
  { id: 'awning', what: 'the striped awning', boxes: [[-3.45, 1.55, 2.1, 2.98, 3.5, 5.42]], moves: ['look_up', 'nod'], lines: ['When it rains, everyone squeezes under there and makes friends.', 'Stripes make everything taste better.'] },
  { id: 'door', what: 'the door down to the street', boxes: [[2.45, 3.75, 0, 2.3, 5.05, 5.4]], moves: ['shake_head', 'face_hopeful'], lines: ['Leaving already? One more coffee.', 'It’s nine flights. I counted on the way up.'] },
  { id: 'bulbs', what: 'the strings of warm bulbs overhead', bulbs: 0.11, boxes: [[-5.4, 5.4, 2.5, 3.4, -4.6, 5.4]], moves: ['look_up', 'face_delighted'], lines: ['Like stars, but reliable.', 'One of them always blinks. Find it and I’ll buy the coffee.'] },
  { id: 'railing', what: 'the glass railing at the edge of the roof', boxes: [[-5.3, 5.3, 0, 1.12, -4.22, -4.02], [-5.32, -5.12, 0, 1.12, -4.2, 3.5], [5.12, 5.32, 0, 1.12, -4.2, 3.5]], moves: ['step_back', 'gasp'], lines: ['Don’t lean too far. I’d have to be brave, and I hate that.', 'It’s a long way down. The view’s worth it.'] },
  { id: 'city', what: 'the city lights below', moves: ['open_hands', 'face_amazed', 'face_dreamy'], lines: ['Every one of those lights is somebody’s evening.', 'I can almost see our place from here.', 'It looks quiet from up here, doesn’t it?'] },
  { id: 'sky', what: 'the dusk sky', moves: ['look_up', 'face_dreamy'], lines: ['That blue only lasts about ten minutes. We’re right on time.', 'Pretty. No, not you. Well, you too.'] },
];
// The village of Hollowmere. Horses and what a quest asks for are added by web/app.js.
const ADVENTURE = [
  { id: 'board', what: 'the notice board in the square', boxes: [[-4.6, -2.4, 0, 2.5, -9.85, -9.3]], start: 'board' },
  { id: 'griffin', what: 'the Drowsy Griffin, the village tavern', boxes: [[-7.6, 7.6, 0, 9, -22.8, -12.4]], plain: true, moves: ['beckon', 'face_warm'], lines: ['The Drowsy Griffin. Warm fire, honest stew, terrible singing.', 'Shall we go in? I can smell the bread.', 'First round is on you.'] },
  { id: 'hearth', what: 'the big fire in the tavern', boxes: [[-6.9, -5.3, 0, 3.0, -19.3, -15.9]], moves: ['hands_together', 'face_warm'], lines: ['Hold your hands out. There. Better.', 'I could listen to that crackle all night.'] },
  { id: 'settle', what: 'the settle by the tavern fire', boxes: [[-4.0, -2.7, 0, 1.6, -18.95, -16.25]], sit: ['settle-left', 'settle-right'], join: true, moves: ['sit'], lines: ['Best seat in Hollowmere.', 'Shift over. I want some of that fire too.'] },
  { id: 'bar', what: 'the bar in the tavern', boxes: [[2.0, 6.8, 0, 2.3, -21.8, -17.9], [-1.6, 1.5, 0, 2.2, -21.8, -20.7]], start: 'tavern' },
  { id: 'bench', what: 'the bench in the square', boxes: [[-1.4, 1.4, 0, 1.0, -2.9, -1.4]], sit: ['bench-left', 'bench-right'], join: true, moves: ['sit'], lines: ['A sit in the sun first. Quests can wait.', 'You can see the whole village from here.'] },
  { id: 'well', what: 'the village well', boxes: [[5.9, 8.1, 0, 3.0, 5.4, 7.6]], moves: ['look_down', 'think'], lines: ['Make a wish. Not out loud.', 'It’s deep. I dropped a stone once and never heard it land.'] },
  { id: 'stall', what: 'the market stall', boxes: [[-10.5, -7.3, 0, 3.0, 2.3, 4.9]], moves: ['face_curious', 'look_around'], lines: ['Apples for the horses. We’ll pay on the way back.', 'Market day must be something here.'] },
  { id: 'cart', what: 'the hay cart', boxes: [[-12.8, -10, 0, 2.2, -7.8, -5.1]], moves: ['shrug', 'giggle'], lines: ['Somebody left in a hurry.', 'I’ve slept in worse. Not much worse.'] },
  { id: 'trough', what: 'the horses’ water trough', boxes: [[11.8, 13.4, 0, 0.8, -9.1, -8.0]], moves: ['nod'], lines: ['The horses know where it is, don’t worry.', 'Ruby will drink from that. Every time.'] },
  { id: 'signpost', what: 'the signpost', boxes: [[4.4, 6.8, 0, 2.7, 1.4, 3.8]], moves: ['point_at_viewer', 'think'], lines: ['Woods, watchtower, lake. Pick one and I’ll follow you.', 'North is stones and old stories. I’m in if you are.'] },
  { id: 'stable', what: 'the stable', boxes: [[13.7, 24.3, 0, 5.5, -15.3, -7.6]], moves: ['face_content', 'look_around'], lines: ['Hay and leather. Good smell.', 'Bramble has the best stall. Bramble insists.'] },
  { id: 'smithy', what: 'the smithy', boxes: [[-22.4, -14.2, 0, 5.5, -14.9, -8.1]], moves: ['face_curious', 'cross_arms'], lines: ['The forge is still warm.', 'New shoes for Ash, one of these days.'] },
  { id: 'hills', what: 'the hills all around', moves: ['look_around', 'face_dreamy'], lines: ['All that, and nowhere we have to be.', 'I want to see what’s behind that one.'] },
  { id: 'sky', what: 'the wide sky', moves: ['look_up', 'face_dreamy'], lines: ['Riding weather.', 'That cloud looks like Ruby. Sort of.'] },
];
export const PLACES = { home: HOME, beach: BEACH, cafe: CAFE, adventure: ADVENTURE };
export const PEOPLE = {
  mira: { id: 'mira', person: true, what: 'you, with a friendly tap on the arm to get your attention', moves: ['wave_small', 'giggle', 'tilt_head', 'wave', 'raise_eyebrow', 'face_curious', 'tuck_hair', 'shrug'], lines: ['Hey, you.', 'Yes? You have my full attention.', 'What’s up?', 'Hi. Again.', 'You rang?', 'Hm? I was miles away.'],
    enough: ['Okay, okay. I’m listening.', 'That tickles. Stop it.', 'Is this thing on? Yes. It’s on.'], enoughMoves: ['laugh', 'act_annoyed', 'hands_on_hips'] },
  you: { id: 'you', person: true, what: 'themselves, showing off a little', moves: ['giggle', 'thumbs_up', 'nod', 'clap'], lines: ['Looking good.', 'Yes, I see you.', 'Nice pose.'] },
  ruby: { id: 'ruby', person: true, what: 'Ruby, your dog, giving her some fuss', moves: ['face_loving', 'giggle', 'hand_on_heart', 'face_delighted'], lines: ['She likes you more than me. It’s fine. I’m fine.', 'Who’s a good girl? She is.', 'Now you’ll never be allowed to stop.', 'Look at that face.'] },
};
