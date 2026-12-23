# Camera timing and the verified athlete card

## Camera timing (`/assessments/camera`)

An athlete films a 20 m sprint on their phone, steps through the video frame
by frame, and marks two frames: the first movement and the chest crossing the
20 m line. The time is the gap between the two frames. It is more precise than
hand timing and needs no timing gates.

- **Frame rate:** measured in the browser from the presented frames
  (`requestVideoFrameCallback`), snapped to a common rate; where the browser
  can't report frames, the athlete picks the rate. Below 50 real frames per
  second (0.02 s a frame) the time is refused; slow motion (120 or 240 fps) is
  best.
- **Slow motion:** many Android phones save slow motion as a normal-speed file
  that plays 4 or 8 times slower. The athlete says so, and the time is divided
  by that factor. Times outside 2–10 s are refused, which catches a missed
  factor.
- **Precision:** each mark can be up to half a frame off, so a time is good to
  about one real frame (±0.004 s at 240 fps). Marks are stored at frame starts,
  so a time is always a whole number of frames.
- **What is stored:** the time (method `plyntiq_camera`), the frame rate, slow
  motion factor, the two media times, the two marked frames as small JPEG
  stills (about 20 KB each), and a SHA-256 of the video file. The video itself
  never leaves the phone. Table `camera_timings`, deleted with the result or the
  account, included in the data export.
- **Locked:** a camera-timed result keeps its time, unit, method and date, since
  they came from the frames. Surface, footwear, conditions and notes can still
  change. To change the time, delete it and time the video again.
- The API checks the time matches the frames (to the hundredth), the frame
  rate, and that frames are JPEG data URLs under 30,000 characters. It can't
  check that the frames show a real 20 m sprint: that's what the frames are
  for. A coach can look at them and judge.

## Verified athlete card (`/card`)

The athlete's card: name, position, level and sport, their fastest
camera-timed 20 m sprint (hand-timed and gate times don't count toward it),
and their readiness score. "Verified" means each sprint time on it comes with
the two video frames it was read from.

- **Make a card link:** a share link labelled "Athlete card" with the
  profile, assessments and `camera_proof` scopes, lasting 180 days. It shows in
  Settings like any coach link and can be turned off there.
- **Save as picture:** a 1080 × 1350 PNG of the card, drawn in the browser.
- **On the link:** the card at the top, then a "Camera-timed sprints" section
  with the start and finish frames side by side for the latest 5 camera times,
  with the sum spelled out: (finish − start) ÷ slow motion = time.

`camera_proof` is a new share scope ("Video frames of camera-timed sprints").
It is off by default on coach links, since the frames are pictures of the
athlete.
