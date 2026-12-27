# Mira's own shape, laid over the Rocketbox base: soft_face for the head and lashes, slim_shape for body and clothes.
# Both take and return points in the rest pose, in Blender's axes (x to her left, -y the way she faces, z up; metres). Joints never move.
import numpy as np

smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
EYE_SCALE = 1.12

def soft_face(points, eyes):
    """eyes: middle of each eyeball. A slim tapered jaw, shorter chin, smaller nose, fuller lips and cheeks, larger eyes, a lighter brow."""
    P = np.array(points, float); x, y, z = P[:, 0].copy(), P[:, 2].copy(), -P[:, 1].copy(); s = np.sign(x); a = np.abs(x)
    X, Y, Z = x.copy(), y.copy(), z.copy()
    near = lambda px, py, pz, r, ry=None, rz=None: np.exp(-((a - px) / r) ** 2 - ((y - py) / (ry or r)) ** 2 - ((z - pz) / (rz or r)) ** 2)
    front = smooth(-.075, -.015, z)
    # Jaw: narrows from below the cheekbones to the chin, its corners lift, and the chin comes up and in.
    low = np.clip((1.612 - y) / .095, 0, 1) ** 1.6; X -= x * .035 * smooth(1.63, 1.60, y) * smooth(1.55, 1.58, y) * front; X -= x * low * (.120 * front + .05 * (1 - front)) * smooth(1.44, 1.49, y)
    X -= x * .10 * smooth(1.520, 1.490, y) * smooth(1.42, 1.46, y)  # neck
    corner = near(.050, 1.527, .000, .020, .020, .030); Y += .0055 * corner; X -= s * .0015 * corner
    Y += .0065 * smooth(1.548, 1.518, y) * smooth(-.01, .03, z) * smooth(1.49, 1.512, y)
    Z -= .0020 * near(0, 1.522, .052, .022, .012, .02)
    # Cheeks: fuller at the front and high up, which also softens the fold beside the nose.
    c = near(.038, 1.584, .046, .017, .015, .022); X += s * .0020 * c; Z += .0024 * c; f = near(.034, 1.560, .045, .016, .016, .02); X += s * .0020 * f; Z += .0020 * f
    # Nose: narrower, a little shorter, tip lifted.
    nose = smooth(.030, .018, a) * smooth(1.562, 1.570, y) * smooth(1.622, 1.600, y) * smooth(.036, .048, z); X -= x * .12 * nose
    tip = near(0, 1.580, .072, .014, .012, .016); Y += .0004 * tip; Z -= .0044 * tip; Z -= .0022 * near(0, 1.598, .066, .010, .010, .02)
    hole = near(.0075, 1.5735, .062, .0065, .0045, .014); Y -= .0016 * hole * smooth(1.5715, 1.5745, y); X -= s * .0010 * hole  # nostrils: smaller, facing down
    # Lips: fuller, a touch narrower.
    m = near(0, 1.549, .057, .024, .011, .02); X -= x * .06 * m
    up, dn = near(0, 1.5545, .060, .017, .0042, .02), near(0, 1.5435, .057, .017, .0048, .02); Z += .0030 * up + .0032 * dn; Y += .0016 * near(0, 1.5575, .060, .015, .0035, .02) - .0014 * near(0, 1.5400, .056, .015, .0040, .02)
    Y += .0010 * near(.0243, 1.548, .046, .006)
    # Brow and forehead: less ridge, a higher softer arch.
    Z -= .0026 * near(.018, 1.6225, .054, .020, .0075, .02); Y += .0022 * near(.036, 1.630, .048, .018, .008, .02); Z += .0022 * near(0, 1.664, .052, .034, .018, .03)
    P = np.c_[X, -Z, Y]
    # Eyes: the lids grow with the eyeball, open slightly more, and lift at the outer corner.
    for e in eyes:
        e = np.array(e, float); d = np.array(points, float) - e; r = np.sqrt((d[:, 0] / 1.30) ** 2 + (d[:, 1] / 1.6) ** 2 + (d[:, 2] / 1.0) ** 2); w = smooth(.0285, .0165, r)
        P += d * ((EYE_SCALE - 1) * w)[:, None]
        out = d[:, 0] * np.sign(e[0]); P[:, 2] += .0016 * w * smooth(.004, .016, out)
        P[:, 2] += .0016 * w * np.exp(-((d[:, 2] - .0055) / .0035) ** 2) * smooth(.016, .006, np.abs(out))
    return P

def slim_shape(points, joints):
    """joints: rest places of LeftArm, LeftForeArm, LeftHand, LeftUpLeg and LeftLeg. Slimmer arms, shoulders, ribs, waist and thighs."""
    P = np.array(points, float); out = P.copy(); x, y, z = P.T; s = np.where(x >= 0, 1.0, -1.0); J = {k: np.array(v, float) for k, v in joints.items()}
    M = np.c_[np.abs(x), y, z]; A, B = J['LeftArm'], J['LeftHand']; d = B - A; t = ((M - A) @ d) / (d @ d); arm = smooth(-.03, .16, t) * smooth(.10, .15, np.abs(x))
    # Arms: closer round the bone, back to full size at the wrist so that hands still fit.
    axis = A + np.clip(t, 0, 1)[:, None] * d; k = np.interp(t, [-.1, .1, .4, .55, .8, .96], [.93, .89, .90, .92, .99, 1.0]); q = axis + (M - axis) * k[:, None]
    M2 = M + (q - M) * arm[:, None]
    # Shoulders: the cap comes in and down, so they slope from the neck.
    cap = smooth(.085, .165, np.abs(x)) * smooth(1.27, 1.36, z) * smooth(.45, .05, t); M2[:, 0] -= .011 * cap; M2[:, 2] -= .006 * cap * smooth(1.36, 1.42, z)
    # Body: ribs and waist, never the hips' joints.
    body = 1 - arm; w = np.interp(z, [.80, .93, 1.02, 1.12, 1.20, 1.30, 1.40, 1.46], [1.0, .99, .955, .92, .93, .955, .96, .95]); u = np.interp(z, [.80, .95, 1.08, 1.20, 1.34, 1.46], [1.0, .99, .95, .98, .98, .96])
    M2[:, 0] += M[:, 0] * (w - 1) * body; M2[:, 1] += (M[:, 1] - .02) * (u - 1) * body
    out = np.c_[M2[:, 0] * s, M2[:, 1], M2[:, 2]]
    H, K = J['LeftUpLeg'], J['LeftLeg']; leg = smooth(.86, .74, z) * smooth(.36, .50, z); g = np.clip((H[2] - z) / (H[2] - K[2]), 0, 1); c = H[None] + g[:, None] * (K - H)
    out[:, 0] += (np.abs(x) - c[:, 0]) * -.07 * leg * s; out[:, 1] += (y - c[:, 1]) * -.06 * leg
    return out
