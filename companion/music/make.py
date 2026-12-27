"""Writes and plays the music Mira and the user listen to. Every sound is worked out here: no samples, no recordings, no outside tunes.

    pip install numpy scipy        (and ffmpeg on the path)
    python music/make.py web       writes web/music/*.mp3 and web/tracks.js. Add a track's id to make only that one.

Each track is a function that places notes on a Song, measured in beats. `part()` marks a section and what can be heard in it,
which is all Mira knows about the music while it plays, so keep those lines true to the notes.
"""
import json, os, re, subprocess, sys, tempfile
from multiprocessing import Pool
from functools import lru_cache
import numpy as np
from scipy.signal import butter, fftconvolve, lfilter, sosfilt
from scipy.io import wavfile

SR = 44100
STEPS = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)


def midi(name):
    m = re.fullmatch(r'([A-G])([#b]*)(\d)', name)
    return STEPS[m[1]] + m[2].count('#') - m[2].count('b') + 12 * (int(m[3]) + 1)


def hz(m): return 440 * 2 ** ((m - 69) / 12)
def notes(text): return [midi(n) for n in text.split()]
def line(text): return [(None if n == 'r' else midi(n), float(d)) for n, d in (w.split('/') for w in text.split())]
def filt(x, kind, f, order=2): return sosfilt(butter(order, np.array(f) / (SR / 2), kind, output='sos'), x)
def times(sec): return np.arange(int(sec * SR)) / SR


def shape(t, dur, a=.005, r=.08):
    """Fades a held note in and out."""
    return np.clip(t / a, 0, 1) * np.clip((dur + r - t) / r, 0, 1)


# ---- instruments: each takes a pitch and a length in seconds, and gives back one mono note ----
@lru_cache(None)
def rhodes(m, dur, hard=.5):
    t, f = times(dur + .5), hz(m)
    tine = np.sin(2 * np.pi * f * 14 * t) * np.exp(-t * 14) * .12 * hard
    body = np.sin(2 * np.pi * f * t + (1.5 * hard * np.exp(-t * 2.2) + .12) * np.sin(2 * np.pi * f * t))
    return (body + tine) * np.exp(-t * (.7 + m / 120)) * shape(t, dur, .003, .25)


@lru_cache(None)
def piano(m, dur, hard=.5):
    t, f, out = times(dur + .4), hz(m), 0
    for n in range(1, 22):
        fn = f * n * np.sqrt(1 + .0004 * n * n)
        if fn > 9000: break
        amp = np.exp(-n * (.62 - .34 * hard)) * abs(np.sin(np.pi * n / 7.3)) ** .5
        fall = (.5 + n * .33) * (.6 + m / 90)
        for cents in (-.6, .7): # two strings, very slightly apart
            out = out + amp * np.sin(2 * np.pi * fn * 2 ** (cents / 1200) * t + n) * (.75 * np.exp(-t * fall * 2) + .25 * np.exp(-t * fall * .45))
    knock = filt(np.random.default_rng(m).normal(size=len(t)), 'lowpass', 900) * np.exp(-t * 90) * .5 * hard
    return (out + knock) * shape(t, dur, .002, .22)


@lru_cache(None)
def pluck(m, dur, bright=.5, ring=.996):
    """A plucked string: a burst of noise going round a loop that dulls it each time."""
    f, t = hz(m), times(dur + .3)
    p = SR / f - .5; n = int(p); frac = p - n
    burst = np.zeros(len(t)); noise = np.random.default_rng(m).uniform(-1, 1, n); burst[:n] = filt(noise - noise.mean(), 'lowpass', 900 + 7000 * bright, 1)
    a = np.zeros(n + 3); a[0] = 1; g = ring ** (110 / f) if f > 110 else ring
    a[n] = -g * .5 * (1 - frac); a[n + 1] = -g * .5; a[n + 2] = -g * .5 * frac
    return lfilter([1], a, burst) * shape(t, dur, .001, .12)


def saw(f, t, bright, drift=0., phase=0.):
    """A saw wave built from its harmonics, with `bright` (in Hz, may change over time) rounding off the top."""
    out = 0; w = 2 * np.pi * np.cumsum(np.full(len(t), f) * (1 + drift)) / SR
    for n in range(1, min(48, int(12000 / f)) + 1):
        out = out + np.sin(n * (w + phase)) / n / np.sqrt(1 + (n * f / bright) ** 4)
    return out


@lru_cache(None)
def pad(m, dur, bright=900, a=1.2, r=1.8):
    t, f = times(dur + r), hz(m); sweep = bright * (.55 + .45 * np.sin(np.pi * np.clip(t / (dur + r), 0, 1)))
    return sum(saw(f * 2 ** (c / 1200), t, sweep, phase=i * 2.1) for i, c in enumerate((-9, 0, 8))) / 3 * shape(t, dur, a, r)


@lru_cache(None)
def brass(m, dur, bright=1500, a=.25):
    """A slow, swelling synthesiser lead with a little vibrato once it settles."""
    t, f = times(dur + .9), hz(m); vib = .0035 * np.sin(2 * np.pi * 5.1 * t) * np.clip((t - .5) / .8, 0, 1)
    sweep = 300 + bright * np.clip(t / (a * 2.2), 0, 1) * np.exp(-t * .25)
    return (saw(f, t, sweep, vib) + saw(f * 1.0045, t, sweep, vib, 1)) / 2 * shape(t, dur, a, .9)


@lru_cache(None)
def synth(m, dur, bright=1800, fall=7.):
    t, f = times(dur + .12), hz(m)
    return saw(f, t, 180 + bright * np.exp(-t * fall)) * shape(t, dur, .003, .1)


@lru_cache(None)
def bass(m, dur, warm=.35):
    t, f = times(dur + .1), hz(m); w = 2 * np.pi * f * t
    return np.tanh(1.3 * (np.sin(w) + warm * np.sin(2 * w) * np.exp(-t * 5) + warm * .4 * np.sin(3 * w) * np.exp(-t * 9))) * shape(t, dur, .006, .09) * np.exp(-t * .8)


@lru_cache(None)
def bell(m, dur=2.5, soft=1.):
    t, f = times(dur), hz(m)
    return (np.sin(2 * np.pi * f * t) + .22 / soft * np.sin(2 * np.pi * f * 3.98 * t) * np.exp(-t * 6)) * np.exp(-t * 1.9) * shape(t, dur - .1, .002, .1)


@lru_cache(None)
def flute(m, dur):
    t, f = times(dur + .15), hz(m); w = 2 * np.pi * np.cumsum(f * (1 + .004 * np.sin(2 * np.pi * 5 * t) * np.clip((t - .25) / .4, 0, 1))) / SR
    air = filt(np.random.default_rng(m).normal(size=len(t)), 'bandpass', (f * .9, min(f * 2.5, 9000)), 1) * .06
    return (np.sin(w) + .18 * np.sin(2 * w) + .06 * np.sin(3 * w) + air) * shape(t, dur, .06, .14)


@lru_cache(None)
def drum(kind, take=0):
    r = np.random.default_rng(take + 100); n = lambda s: r.normal(size=int(s * SR))
    if kind == 'kick': t = times(.4); return np.tanh(1.6 * np.sin(2 * np.pi * (47 * t + 6.5 * (1 - np.exp(-t * 32)))) * np.exp(-t * 9)) + filt(n(.4), 'highpass', 2500) * np.exp(-t * 400) * .12
    if kind == 'soft kick': t = times(.4); return np.sin(2 * np.pi * (50 * t + 2.6 * (1 - np.exp(-t * 30)))) * np.exp(-t * 11) * np.clip(t / .003, 0, 1)
    if kind == 'snare': t = times(.35); return filt(n(.35), 'bandpass', (900, 8500)) * np.exp(-t * 17) * .55 + np.sin(2 * np.pi * 185 * t) * np.exp(-t * 26) * .5
    if kind == 'clap': t = times(.35); return filt(n(.35), 'bandpass', (900, 5500)) * sum(np.exp(-np.clip(t - d, 0, 9) * (90 if d < .025 else 15)) * (t >= d) for d in (0, .011, .024)) * .4
    if kind == 'hat': t = times(.09); return filt(n(.09), 'highpass', 7500) * np.exp(-t * 65) * .5
    if kind == 'open hat': t = times(.32); return filt(n(.32), 'highpass', 6800) * np.exp(-t * 12) * np.clip((.32 - t) / .03, 0, 1) * .45
    if kind == 'shaker': t = times(.12); return filt(n(.12), 'bandpass', (4500, 11000)) * np.sin(np.pi * np.clip(t / .11, 0, 1)) ** 2 * .45
    if kind == 'rim': t = times(.08); return (np.sin(2 * np.pi * 1720 * t) * .6 + np.sin(2 * np.pi * 520 * t)) * np.exp(-t * 75) * .5
    if kind == 'brush': t = times(.3); return filt(n(.3), 'bandpass', (1500, 9000), 1) * np.clip(t / .03, 0, 1) * np.exp(-t * 14) * .4
    if kind == 'ride': t = times(1.1); return (sum(np.sin(2 * np.pi * f * t + f) for f in (3170, 4230, 5410, 6890, 8120)) * .07 * np.exp(-t * 4) + filt(n(1.1), 'highpass', 7000) * .13 * np.exp(-t * 9)) * np.clip((1.1 - t) / .1, 0, 1)
    raise ValueError(kind)


@lru_cache(None)
def room(seconds, dark):
    """The echo of a room as a stereo burst of noise that dies away, the high notes first."""
    r, t, out = np.random.default_rng(7), times(seconds), []
    for _ in range(2):
        x = r.normal(size=len(t)); low = filt(x, 'lowpass', dark); high = filt(x, 'highpass', dark)
        y = low * np.exp(-t * 6.9 / seconds) + high * np.exp(-t * 16 / seconds) * .5
        y = filt(y, 'highpass', 180) * np.clip(t / .012, 0, 1); out.append(y / np.sqrt((y ** 2).sum()))
    return np.stack(out)


# ---- a song: notes placed in beats, on separate buses that can be treated on their own ----
class Song:
    def __init__(self, id, title, bpm, beats, *, mood, about, bar=4, swing=0., tail=5., level=-16):
        self.__dict__.update(id=id, title=title, bpm=bpm, beats=beats, mood=mood, about=about, bar=bar, swing=swing, level=level)
        self.r = np.random.default_rng(sum(map(ord, id))); self.n = int((beats * 60 / bpm + tail) * SR); self.bus = {}; self.parts = []

    def part(self, beat, text, energy): self.parts.append(dict(at=round(beat * 60 / self.bpm, 1), hear=text, energy=energy))
    def secs(self, beats): return round(beats * 60 / self.bpm, 4)

    def put(self, bus, beat, sound, vol=1., pan=0., loose=.006):
        half = beat * 2 % 1 >= .5 if self.swing < 0 else beat % 1 == .5 # negative swing: sixteenths, positive: eighths
        at = (beat + (abs(self.swing) if half else 0)) * 60 / self.bpm + self.r.normal() * loose
        i = max(0, int(at * SR)); b = self.bus.setdefault(bus, np.zeros((2, self.n))); s = sound[:self.n - i] * vol * (1 + self.r.normal() * loose * 10)
        ang = (pan + 1) * np.pi / 4; b[0, i:i + len(s)] += s * np.cos(ang); b[1, i:i + len(s)] += s * np.sin(ang)

    def chord(self, bus, beat, dur, pitches, play, vol=1., spread=.5, strum=0., **k):
        for i, m in enumerate(pitches):
            where = (i / max(1, len(pitches) - 1) * 2 - 1) * spread
            self.put(bus, beat + strum * i, play(m, self.secs(dur), **k), vol, where, .004)

    def tune(self, bus, beat, text, play, vol=1., pan=0., gap=.0, up=0, **k):
        for m, d in line(text):
            if m is not None: self.put(bus, beat, play(m + up, self.secs(d - gap), **k), vol, pan)
            beat += d
        return beat

    def echo(self, bus, beats, amount=.35, dark=2500):
        src = self.bus[bus]; step = int(self.secs(beats) * SR); wet = filt(src, 'lowpass', dark, 1); out = src.copy()
        for k in range(1, 6):
            if k * step >= self.n: break
            out[:, k * step:] += (wet if k % 2 else wet[::-1])[:, :-k * step] * amount ** k
        self.bus[bus] = out

    def duck(self, bus, hits, depth=.5, back=.22):
        """Makes room for the kick by dipping a bus on each hit."""
        g = np.ones(self.n)
        for b in hits:
            i = int(self.secs(b) * SR); t = np.arange(min(self.n - i, int(back * 2 * SR))) / SR
            g[i:i + len(t)] = np.minimum(g[i:i + len(t)], 1 - depth * np.exp(-t / back * 2.2))
        self.bus[bus] *= g

    def save(self, folder, mix, hall=(1.8, 3500)):
        """mix: bus -> (level, how much of it is sent to the room)."""
        dry = sum(self.bus[b] * lv for b, (lv, _) in mix.items()); send = sum(self.bus[b] * lv * w for b, (lv, w) in mix.items())
        assert set(mix) == set(self.bus), set(mix) ^ set(self.bus)
        wet = np.stack([fftconvolve(send[c], room(*hall)[c])[:self.n] for c in (0, 1)])
        x = filt(dry + wet, 'highpass', 28); x *= .5 / np.sqrt(np.mean(x ** 2)) / 3.2; x = np.tanh(x * 1.15) / 1.15
        fade = int(2.5 * SR); x[:, -fade:] *= np.linspace(1, 0, fade) ** 1.5
        with tempfile.TemporaryDirectory() as d:
            wav = f'{d}/a.wav'; wavfile.write(wav, SR, (x.T / max(1, np.abs(x).max()) * 32000).astype(np.int16))
            loud = subprocess.run(['ffmpeg', '-hide_banner', '-i', wav, '-af', f'loudnorm=I={self.level}:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'], capture_output=True, text=True).stderr
            m = json.loads(loud[loud.rindex('{'):])
            fix = f"loudnorm=I={self.level}:TP=-1.5:LRA=11:linear=true:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}"
            os.makedirs(f'{folder}/music', exist_ok=True)
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', fix, '-ar', str(SR), '-codec:a', 'libmp3lame', '-b:a', '112k', '-map_metadata', '-1', '-metadata', f'title={self.title}', f'{folder}/music/{self.id}.mp3'], check=True)
        return dict(id=self.id, title=self.title, mood=self.mood, about=self.about, bpm=self.bpm, bar=self.bar, seconds=round(self.n / SR, 1), parts=self.parts)


# ---- the tracks ----
def rain_on_glass(out):
    s = Song('rain-on-glass', 'Rain on Glass', 60, 128, mood='calm', about='slow, wide synthesiser music for looking out at the city; D minor, no drums', level=-18)
    chords = [notes(c) for c in ('D3 A3 C4 E4 F4', 'Bb2 F3 A3 C4 D4', 'G2 F3 Bb3 D4 A4', 'A2 G3 D4 E4 A4', 'F2 E3 A3 C4 G4', 'E2 G3 C4 E4 G4', 'D2 F3 A3 C4 E4', 'Bb2 F3 A3 D4 F4')]
    s.part(0, 'soft synthesiser chords coming in slowly over a low hum, with small bells far away', .1)
    s.part(32, 'a warm, brassy synthesiser line rises over the chords', .25)
    s.part(64, 'the big melody, wide open, the fullest part of the piece', .4)
    s.part(96, 'the melody has gone; bells and chords drift apart', .15)
    for k in range(16):
        c = chords[k % 8]; s.chord('pad', k * 8, 7.6, c[1:], pad, .5, .8, bright=750 + 500 * (4 <= k < 12)); s.put('low', k * 8, pad(c[0] if c[0] < 46 else c[0] - 12, 7.6, 260, .8, 1.6), 1.1)
        scale = [m for m in (74, 77, 79, 81, 84, 86, 89) if m % 12 in {x % 12 for x in c} or m % 12 in (2, 9)]
        for b in sorted(s.r.choice(np.arange(1, 16), 3 if k < 4 or k > 11 else 2, replace=False)): s.put('bell', k * 8 + b / 2, bell(int(s.r.choice(scale)), 3.), .25 + .15 * s.r.random(), s.r.uniform(-.8, .8))
    a = 'A3/3 C4/1 E4/4 D4/3 C4/1 A3/4 A3/3 D4/1 F4/4 D4/6 r/2'
    b = 'G4/3 A4/1 C5/4 G4/3 E4/1 G4/4 F4/3 E4/1 D4/4 E4/3 G4/1 D4/4 A4/3 C5/1 E5/4 D5/3 C5/1 A4/4 A4/3 G4/1 F4/4 D4/6 r/2'
    s.tune('lead', 32, a, brass, .8, bright=1100); s.tune('lead', 64, b, brass, .85, .1, bright=1700); s.tune('lead2', 64, b, brass, .3, -.5, up=-12, bright=900)
    s.chord('pad', 128, 2, notes('D3 A3 E4 F4'), pad, .5, .8)
    s.echo('bell', 1.5, .5); s.echo('lead', 1, .3)
    hiss = filt(s.r.normal(size=(2, s.n)), 'bandpass', (700, 5000), 1); s.bus['rain'] = hiss * (.8 + .2 * np.sin(2 * np.pi * np.arange(s.n) / SR / 11)) * .02
    return s.save(out, dict(pad=(.5, .6), low=(.42, .1), bell=(.8, 1.), lead=(.5, .7), lead2=(.5, .6), rain=(1, 0)), (4.5, 2200))


def late_noodles(out):
    s = Song('late-noodles', 'Late Noodles', 76, 160, mood='warm', about='lazy lo-fi beat with an electric piano and vinyl crackle; good for talking over', swing=-.045)
    chords = [notes(c) for c in ('Ab2 G3 C4 Eb4 Bb4', 'G2 F3 Bb3 D4 A4', 'C2 Eb3 Bb3 D4 G4', 'Bb1 Ab3 Db4 F4 C5', 'Ab2 G3 C4 Eb4 Bb4', 'G2 F3 B3 Eb4 Ab4', 'C2 Eb3 Bb3 D4 F4', 'F2 Eb3 A3 D4 G4')]
    s.part(0, 'just the electric piano and some vinyl crackle', .15); s.part(16, 'the drums and bass drop in, lazy and a little behind the beat', .45)
    s.part(48, 'a small plucked tune over the top', .5); s.part(80, 'the drums step back and the electric piano has it to itself', .25)
    s.part(96, 'the beat is back, with the tune and some bells answering it', .55); s.part(144, 'winding down, the drums drop away', .2)
    for bar in range(40):
        c = chords[(bar + 4) % 8]; b = bar * 4
        s.chord('keys', b, 2.3, c[1:], rhodes, .5, .5, .015, hard=.45); s.chord('keys', b + 2.5, 1.3, c[2:], rhodes, .32, .5, hard=.35)
        beat = 4 <= bar < 20 or 24 <= bar < 36
        if beat:
            for at, d, up in ((0, 1.4, 0), (1.75, .5, 0), (2.5, .9, 7 if bar % 2 else 12)): s.put('bass', b + at, bass(max(c[0], 32) + (up if c[0] < 40 else up - 12 if up == 12 else 0), s.secs(d)), .9 if at == 0 else .65)
            for at in (0, 1.75, 2.5) if bar % 2 else (0, 2.25): s.put('drums', b + at, drum('soft kick'), 1., 0, .008)
            for at in (1, 3): s.put('drums', b + at + .02, drum('snare', bar % 3), .5, .05, .008)
            for i in range(8): s.put('drums', b + i / 2, drum('hat', i % 3), .28 if i % 2 else .42, -.25, .008)
            if bar % 4 == 3: s.put('drums', b + 3.75, drum('snare', 1), .18)
    tune = 'r/.5 G4/.5 Bb4/.5 C5/1 Bb4/.5 G4/1 F4/1.5 D4/.5 F4/2 r/.5 G4/.5 Bb4/.5 D5/1 C5/.5 Bb4/1 Ab4/1.5 F4/.5 Ab4/1 C5/1 Bb4/1.5 G4/.5 Eb4/2 F4/.5 G4/.5 Ab4/.5 B4/1.5 Ab4/1 G4/3 r/1 r/.5 A4/.5 C5/.5 A4/1 G4/1.5'
    for b in (48, 112): s.tune('pluck', b, tune, pluck, .8, .2, bright=.35)
    for b, t in ((100, 'Bb5/.5 G5/1.5 r/2'), (108, 'D5/.5 F5/.5 G5/3'), (120, 'Bb5/.5 G5/1.5 r/2'), (128, 'C6/.5 Bb5/.5 G5/3')): s.tune('bell', b, t, lambda m, d: bell(m, 2.), .3, -.4)
    s.chord('keys', 160, 4, notes('Ab2 Eb3 G3 C4 Eb4 Bb4'), rhodes, .5, .5, .04, hard=.4)
    wob = 1 + .22 * np.sin(2 * np.pi * 4.2 * np.arange(s.n) / SR); s.bus['keys'] *= np.stack([wob, 2 - wob]); s.bus['keys'] = filt(s.bus['keys'], 'lowpass', 3200)
    s.bus['drums'] = filt(np.tanh(s.bus['drums'] * 1.4), 'lowpass', 7000); s.echo('pluck', .75, .3); s.echo('bell', .75, .45)
    dust = np.zeros((2, s.n)); at = s.r.integers(0, s.n, int(s.n / SR * 9)); dust[s.r.integers(0, 2, len(at)), at] = s.r.normal(size=len(at)) * s.r.random(len(at)) ** 3
    s.bus['vinyl'] = filt(dust, 'bandpass', (1200, 7000), 1) * 1.1 + filt(s.r.normal(size=(2, s.n)), 'bandpass', (400, 3000), 1) * .0035
    return s.save(out, dict(keys=(.55, .25), bass=(.48, 0), drums=(.68, .08), pluck=(.95, .35), bell=(.52, .5), vinyl=(.8, 0)), (1.6, 3000))


def neon_avenue(out):
    s = Song('neon-avenue', 'Neon Avenue', 104, 224, mood='bright', about='driving eighties-style synth music, like a night drive; made to move to', level=-15)
    A = [notes(c) for c in ('A2 A3 C4 E4 G4', 'F2 A3 C4 E4 G4', 'C3 G3 C4 E4 D5', 'G2 G3 B3 D4 A4')]; B = [notes(c) for c in ('F2 A3 C4 E4 G4', 'G2 G3 B3 D4 E4', 'E2 G3 B3 D4 E4', 'A2 A3 C4 E4 B4')]
    s.part(0, 'a quick, glittering synthesiser pattern on its own', .35); s.part(32, 'the kick drum and pulsing bass come in', .7); s.part(64, 'the main tune on a bright lead synthesiser', .85)
    s.part(128, 'a breather: no drums, just held chords and the pattern', .4); s.part(160, 'everything back at once, with the tune an octave higher', 1.); s.part(208, 'the drums stop and the pattern fades out', .3)
    kicks = []
    for bar in range(56):
        c = (B if 24 <= bar < 32 or 48 <= bar < 52 else A)[bar % 4]; b = bar * 4; full = 8 <= bar < 32 or 40 <= bar < 52
        s.chord('pad', b, 3.9, c[1:], pad, .4, .9, bright=1300 if full else 900, a=.15, r=.5)
        up = c[1:] + [c[1] + 12]
        for i, n in enumerate((0, 2, 1, 3, 2, 4, 1, 3) * 2): s.put('arp', b + i / 4, synth(up[n] + 12, s.secs(.22), 2600 if full else 1500 + bar % 8 * 120, 11), .42 if i % 4 else .58, .5 if i % 2 else -.5, .001)
        if full or bar in (6, 7):
            for i in range(8): s.put('bass', b + i / 2, synth(c[0] - (12 if c[0] > 40 else 0) + (12 if i % 4 == 3 else 0), s.secs(.42), 900, 9), .8 if i % 2 else .95, 0, .001)
        if full:
            for i in range(4): s.put('kick', b + i, drum('kick'), 1., 0, 0); kicks.append(b + i)
            for i in (1, 3): s.put('snare', b + i, drum('snare', 2) , .75, 0, 0); s.put('snare', b + i, drum('clap', 1), .5, 0, 0)
            for i in range(8): s.put('hats', b + i / 2, drum('open hat' if i % 2 else 'hat', i % 3), .33 if i % 2 else .3, .3, .002)
        if bar in (31, 39, 51):
            for i in range(4): s.put('snare', b + 3 + i / 4, drum('snare', i), .35 + i * .13, 0, 0)
    tune = 'E5/1.5 D5/.5 C5/1 D5/1 C5/1.5 A4/.5 G4/2 E5/1.5 D5/.5 E5/1 G5/1 D5/3 r/1 E5/1.5 D5/.5 C5/1 D5/1 C5/1.5 A4/.5 C5/2 G5/1.5 E5/.5 D5/1 C5/1 B4/3 r/1'
    turn = 'A4/1 C5/1 E5/2 D5/1 B4/1 G4/2 B4/1 D5/1 E5/2 C5/1.5 B4/.5 A4/2'
    s.tune('lead', 64, tune, brass, .7, 0, .05, bright=3200, a=.02); s.tune('lead', 96, turn + ' ' + turn, brass, .7, 0, .05, bright=3000, a=.02); s.tune('lead', 160, tune, brass, .55, 0, .05, 12, bright=3600, a=.02); s.tune('lead', 160, tune, brass, .4, 0, .05, bright=2600, a=.02); s.tune('lead', 192, turn, brass, .6, 0, .05, bright=3200, a=.02)
    s.chord('pad', 224, 2, notes('A3 C4 E4 B4'), pad, .5, .9, bright=900, a=.05); s.put('bass', 224, synth(33, 2.5, 500, 2), .8)
    for x in ('pad', 'bass', 'arp'): s.duck(x, kicks, .55 if x == 'pad' else .4)
    s.echo('arp', .75, .4, 4000); s.echo('lead', .75, .28)
    return s.save(out, dict(pad=(.42, .35), arp=(.34, .3), bass=(.34, 0), kick=(.72, 0), snare=(.6, .35), hats=(.6, .05), lead=(.42, .4)), (2.2, 4500))


def low_lamp(out):
    s = Song('low-lamp', 'Low Lamp', 100, 208, mood='warm', about='a small jazz trio, piano, double bass and brushes, playing an easy swing in F', swing=.14)
    V = dict(F='F2 A3 E4 G4 C5', Dm='D2 F3 C4 E4 A4', Gm='G2 F3 Bb3 D4 A4', C='C2 E3 Bb3 D4 A4', Am='A2 G3 C4 E4 B4', D='D2 F#3 C4 E4 Bb4', Bb='Bb2 A3 D4 F4 C5', Bbm='Bb2 G3 Db4 F4 C5'); V = {k: notes(v) for k, v in V.items()}
    A = ['F', 'Dm', 'Gm', 'C', 'Am', 'D', 'Gm', 'C']; B = ['Bb', 'Bbm', 'Am', 'D', 'Gm', 'Gm', 'C', 'C']; form = A[:4] + A + A + B + A + A + A[:4] + ['Gm', 'C', 'F', 'F']
    s.part(0, 'a short piano introduction with the bass finding its feet', .3); s.part(16, 'the piano plays the tune, with a walking bass and brushes', .5); s.part(80, 'the middle section, a little wistful', .45)
    s.part(112, 'the piano goes off on its own, making new lines from the tune', .6); s.part(144, 'the tune comes home for the last time', .5); s.part(192, 'a gentle ending', .3)
    for bar, name in enumerate(form):
        c = V[name]; b = bar * 4; root = c[0]; nxt = V[form[min(bar + 1, len(form) - 1)]][0]; third = (c[1] - root) % 12 if name not in ('Bbm', 'Gm', 'Am') else 3
        last = bar >= len(form) - 2
        if last: walk = [(root, 3.8)] if bar == len(form) - 2 else []
        elif bar < 4: walk = [(root, 1.9), (root + 7, 1.9)]
        else: walk = [(root, .95), (root + third if bar % 2 else root + 7, .95), (root + 7 if bar % 2 else root + (12 if root < 40 else third), .95), (nxt + (1 if bar % 3 else -1), .95)]
        at = b
        for m, d in walk:
            m = m if m > 27 else m + 12; s.put('bass', at, bass(m, s.secs(d), .55), .9); s.put('string', at, pluck(m, s.secs(d), .2), .8); at += 1 if d < 1 else 2
        if last: s.chord('comp', b, 3.8, c[1:], piano, .4, .3, .03, hard=.3) if bar == len(form) - 2 else None
        else:
            for t, d in (((0, 1.4), (2.5, .6)), ((1.5, 1.2),), ((0, .5), (1.5, 1.8)), ((.5, 1.2), (3, .8)))[(bar * 3 + bar // 4) % 4]: s.chord('comp', b + t, d, c[1:4], piano, .34, .3, hard=.25)
        if 4 <= bar < len(form) - 2:
            for t in (0, 1, 1.5, 2, 3, 3.5): s.put('drums', b + t, drum('ride', int(t * 2) % 4), .5 if t in (1, 3) else .34, .3)
            for t in (1, 3): s.put('drums', b + t, drum('brush', bar % 4), .55, -.2)
            for t in (0, 2): s.put('drums', b + t, drum('soft kick'), .2)
    head = 'r/1 C5/.5 A4/.5 G4/1 A4/1 F4/1.5 E4/.5 D4/2 r/1 D5/.5 Bb4/.5 A4/1 Bb4/1 G4/3 r/1 r/1 E5/.5 C5/.5 B4/1 C5/1 A4/1.5 F#4/.5 E4/2 r/.5 D4/.5 F4/.5 A4/.5 C5/1 Bb4/1 G4/3 r/1'
    middle = 'D5/1.5 C5/.5 A4/2 Db5/1.5 C5/.5 G4/2 C5/1.5 B4/.5 G4/2 E4/.5 F#4/.5 A4/1 C5/2 Bb4/1.5 A4/.5 F4/2 r/.5 G4/.5 A4/.5 Bb4/.5 D5/2 C5/1.5 Bb4/.5 A4/1 G4/1 E4/3 r/1'
    solo = 'r/.5 A4/.5 C5/.5 E5/.5 G5/.5 E5/.5 C5/1 r/.5 A4/.5 D5/.5 F5/.5 E5/1 C5/1 Bb4/.5 D5/.5 F5/.5 A5/.5 G5/1 D5/1 E5/.5 D5/.5 Bb4/.5 A4/.5 G4/1 r/1 r/.5 B4/.5 C5/.5 E5/.5 G5/1.5 E5/.5 F#5/.5 E5/.5 D5/.5 C5/.5 A4/1 r/1 Bb4/.5 A4/.5 Bb4/.5 D5/.5 F5/1 D5/1 C5/.5 A4/.5 G4/.5 E4/.5 D4/1 r/1'
    s.tune('tune', 0, 'r/8 r/1 A4/.5 Bb4/.5 D5/2 C5/1 A4/.5 G4/.5 E4/2', piano, .6, .1, hard=.4)
    for b, t, h in ((16, head, .5), (48, head, .55), (80, middle, .5), (112, solo, .65), (144, head, .5), (176, head.split(' r/1 r/1 E5')[0], .4)): s.tune('tune', b, t, piano, .75, .1, hard=h)
    s.tune('tune', 192, 'r/1 D5/1 C5/1 Bb4/1 A4/1 G4/1 E4/2 G5/.5 E5/.5 C5/7', piano, .6, .1, hard=.35)
    return s.save(out, dict(comp=(.45, .25), tune=(.55, .28), bass=(.38, .02), string=(.7, .1), drums=(1., .2)), (1.4, 3800))


def salt_air(out):
    s = Song('salt-air', 'Salt Air', 124, 256, mood='bright', about='a breezy bossa nova with nylon guitar and flute; sounds like somewhere warm by the sea', level=-16)
    A = [notes(c) for c in ('D2 F#3 C#4 E4 A4', 'D2 F#3 C#4 E4 A4', 'B1 A3 D#4 F#4 C5', 'B1 A3 D#4 F#4 C5', 'E2 G3 D4 F#4 B4', 'E2 G3 D4 F#4 B4', 'A1 G3 C#4 F#4 B4', 'A1 G3 C#4 E4 B4')]
    B = [notes(c) for c in ('G2 F#3 B3 D4 A4', 'G2 F#3 B3 D4 A4', 'G2 E3 Bb3 D4 A4', 'G2 E3 Bb3 D4 A4', 'F#2 E3 A3 C#4 G#4', 'B1 A3 D#4 F#4 C5', 'E2 G3 D4 F#4 B4', 'A1 G3 C#4 F#4 B4')]
    form = A + A + A + B + A + A + B + A
    s.part(0, 'a nylon-string guitar on its own', .3); s.part(32, 'a shaker and a soft drum join, then a flute takes the tune', .5); s.part(96, 'the tune lifts and goes somewhere a little sadder', .55)
    s.part(128, 'the guitar and bass take over while the flute rests, with bells dotted about', .5); s.part(160, 'the flute returns with the main tune', .6); s.part(224, 'the last time round, settling down', .4)
    for bar, c in enumerate(form):
        b = bar * 4; r = c[0] if c[0] > 27 else c[0] + 12; low = r if r > 32 else r + 12
        for t in ((0, 1.5, 3) if bar % 2 == 0 else (.5, 2, 3.5)): s.chord('guitar', b + t, .9, c[1:], pluck, .5 if t else .6, .35, .02, bright=.45)
        if bar < 8:
            for t, m in ((0, low), (2, low + 7)): s.put('guitar', b + t, pluck(m, s.secs(1.8), .3), .6)
        if bar >= 8:
            for t, m, d in ((0, r, 1.4), (1.5, r + 7 if r < 36 else r - 5, .5), (2, r + 7 if r < 36 else r - 5, 1.4), (3.5, r, .5)): s.put('bass', b + t, bass(m + (12 if m < 31 else 0), s.secs(d), .3), .8 if t % 2 == 0 else .55)
            for i in range(8): s.put('perc', b + i / 2, drum('shaker', i % 4), .5 if i % 4 == 0 else .3, .35)
            for t in ((0, 1.5, 3) if bar % 2 == 0 else (1, 2.5)): s.put('perc', b + t, drum('rim'), .32, -.3)
            for t in (0, 2): s.put('perc', b + t, drum('soft kick'), .5 if t else .35)
    a = 'r/1 F#5/2 E5/1 C#5/1.5 A4/2.5 r/1 F#5/1.5 E5/.5 D#5/1 C5/1.5 A4/2.5 r/1 G5/2 F#5/1 D5/1.5 B4/2.5 r/1 F#5/1.5 E5/.5 C#5/1 B4/4'
    bb = 'B4/1.5 D5/.5 F#5/2 E5/1.5 D5/2.5 Bb4/1.5 D5/.5 E5/2 D5/1.5 Bb4/2.5 A4/1.5 C#5/.5 E5/2 D#5/1.5 C5/.5 A4/2 G4/1 B4/1 D5/1 F#5/1 E5/1.5 C#5/.5 B4/2'
    for b, t in ((64, a), (96, bb), (160, a), (192, bb), (224, a)): s.tune('flute', b, t, flute, .7, -.1, .08)
    for b, t in ((128, 'r/2 A5/1 E5/3 C#5/2 r/2 C6/1 A5/3 F#5/2'), (144, 'r/2 B5/1 G5/3 E5/2 r/2 B5/1 G5/3 E5/2')): s.tune('bell', b, t, lambda m, d: bell(m, 2.2, 2.), .3, .4)
    s.chord('guitar', 256, 5, notes('D3 A3 C#4 F#4 E5'), pluck, .6, .35, .08, bright=.4); s.put('bass', 256, bass(38, 2.5, .3), .8)
    s.echo('flute', 1, .18)
    return s.save(out, dict(guitar=(1.2, .2), bass=(.38, 0), perc=(.6, .12), flute=(.33, .45), bell=(.5, .6)), (1.7, 4200))


def second_floor(out):
    s = Song('second-floor', 'Second Floor', 116, 240, mood='bright', about='warm, groovy disco with an octave bass and strings; the one to dance to', level=-15)
    C = [notes(c) for c in ('E2 G3 D4 F#4 B4', 'A2 G3 C#4 F#4 B4', 'D2 F#3 C#4 E4 A4', 'B1 A3 D4 F#4 C#5')]; D = [notes(c) for c in ('G2 F#3 B3 D4 A4', 'F#2 A3 C#4 E4 G#4', 'E2 G3 B3 D4 F#4', 'A2 G3 C#4 E4 B4')]
    s.part(0, 'a steady kick drum and hi-hats, with electric piano stabs', .6); s.part(32, 'the octave bass line locks in', .8); s.part(64, 'strings sweep in over the groove with the tune', .95)
    s.part(128, 'the drums drop out: electric piano and strings only, building back up', .45); s.part(160, 'the full groove again, with bells sparkling over the strings', 1.); s.part(224, 'the band drops away and leaves the electric piano', .5)
    kicks = []
    for bar in range(60):
        c = (D if 24 <= bar < 32 or 48 <= bar < 56 else C)[bar % 4]; b = bar * 4; root = c[0] if c[0] > 27 else c[0] + 12; low = root if root < 40 else root; beat = bar < 32 or 40 <= bar < 56
        for t, d in ((0, .4), (.75, .3), (1.5, .8), (2.75, .3), (3.5, .4)) if beat else ((0, 3.6),): s.chord('keys', b + t, d, c[1:], rhodes, .42, .5, hard=.75)
        if beat:
            for i in range(4): s.put('kick', b + i, drum('kick'), 1., 0, 0); kicks.append(b + i); s.put('hats', b + i + .5, drum('open hat', i), .5, .2, .002)
            for i in range(16): s.put('hats', b + i / 4, drum('hat', i % 3), .28 if i % 4 else .34, -.3, .002)
            if bar >= 4:
                for i in (1, 3): s.put('clap', b + i, drum('clap', i), .8, 0, .002)
        if 8 <= bar < 32 or 40 <= bar < 56:
            for i, (t, u) in enumerate(((0, 0), (.5, 12), (1, 0), (1.5, 12), (2, 0), (2.5, 12), (2.75, 10 if bar % 4 != 2 else 9), (3, 7), (3.5, 12))): s.put('bass', b + t, synth(low + u, s.secs(.22 if t == 2.5 else .4), 1000, 10), .95 if u == 0 else .7, 0, .002)
        if bar >= 16 and bar < 56: s.chord('strings', b, 3.8, [m + 12 for m in c[2:]], pad, .3, .9, bright=2400, a=.12, r=.35)
        if bar in (31, 39):
            for i in range(8): s.put('clap', b + 2 + i / 4, drum('clap', i), .25 + i * .07, 0, 0)
    tune = 'B4/1.5 D5/.5 F#5/2 E5/1.5 C#5/.5 B4/2 A4/1.5 C#5/.5 E5/2 D5/1.5 C#5/.5 B4/2'
    turn = 'D5/1 B4/1 F#5/2 E5/1 C#5/1 A4/2 B4/1 D5/1 G5/2 F#5/1.5 E5/.5 C#5/2'
    for b, t in ((64, tune), (80, tune), (96, turn), (112, turn), (144, tune), (160, tune), (176, tune), (192, turn), (208, turn)):
        s.tune('lead', b, t, pad, .8, .1, .1, 12, bright=2600, a=.05, r=.25); s.tune('lead', b, t, pad, .6, -.2, .1, bright=2000, a=.05, r=.25)
    for b in range(160, 224, 8): s.tune('bell', b, 'r/3 F#6/.5 E6/.5 C#6/1 A5/1 B5/2' if b % 16 == 0 else 'r/2 E6/.5 C#6/.5 B5/1 A5/1 F#5/3', lambda m, d: bell(m, 1.6), .25, .5)
    s.chord('keys', 240, 4, notes('E2 G3 D4 F#4 B4'), rhodes, .5, .5, .03, hard=.5)
    for x, d in (('keys', .3), ('strings', .5), ('bass', .35), ('lead', .25)): s.duck(x, kicks, d, .18)
    s.echo('bell', .75, .4)
    return s.save(out, dict(keys=(.5, .2), kick=(.78, 0), hats=(.5, .05), clap=(.8, .25), bass=(.37, 0), strings=(.38, .35), lead=(.36, .4), bell=(.4, .5)), (1.6, 4500))


TRACKS = [late_noodles, rain_on_glass, low_lamp, salt_air, neon_avenue, second_floor]
def call(name, out): return globals()[name](out)
if __name__ == '__main__':
    out, only = sys.argv[1], sys.argv[2:]; listing = f'{out}/tracks.js'; old = {}
    if only and os.path.exists(listing): old = {t['id']: t for t in json.loads(open(listing).read().split('export const TRACKS = ')[1].rstrip().rstrip(';'))}
    todo = [f for f in TRACKS if not only or f.__name__.replace('_', '-') in only]
    with Pool(min(4, len(todo))) as p: new = {t['id']: t for t in p.starmap(call, [(f.__name__, out) for f in todo], 1)}
    made = [new.get(i) or old[i] for i in (f.__name__.replace('_', '-') for f in TRACKS)]
    with open(listing, 'w') as f: f.write('// Written by music/make.py. `hear` is what can be heard from `at` seconds on; `energy` runs from 0 to 1.\nexport const TRACKS = [\n' + ',\n'.join('  ' + json.dumps(t, ensure_ascii=False) for t in made) + '\n];\n')
