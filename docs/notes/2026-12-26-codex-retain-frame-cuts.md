# Keep frame cuts and the last picture

At 25 fps, 1.16 seconds is the start of picture 29. Multiplying that time
by 25 can give a value just below 29. The editor and graph now keep the
cut when it exactly equals the next frame index divided by the frame rate.
An earlier request still rounds down.

Both handles measure from the start of the clip. The editor checks the
pointer against the frame position on the track to avoid losing a picture
when converting pixels to seconds. OUT can reach the full source duration
even when the last frame ends between grid points. The graph keeps that
duration when it clamps a clip or runs a full clip again.

An exact drag to pixel 400 on a 600-pixel track could put the calculated
end at pixel 400.00000000000006. That dropped the last picture. Both
handles now compare positions as fractions of the track width, allowing
only for floating-point roundoff in that comparison. A drag one pixel
earlier still selects the preceding picture. The four reproduced OUT cuts
kept the same pictures as before the regression in both export paths
with FFmpeg 9.0.2. The 3.6-second cut included picture 89. With FFmpeg
7.1.5 it still ended at picture 88, as it did before the regression.

Local checks used marked pictures at 24, 25, 30, 30000/1001 and 60 fps.
With FFmpeg 9.0.2, direct and graph exports kept the selected pictures
and length on repeat and through a full pass over the output. At 30 fps,
34 pictures measured 1.133008 seconds, about 0.325 ms short. The same cut
gave the same duration before the change. The difference did not grow.

FFmpeg 7.1.5 still produced some MP4 files with a short duration or a
missing last picture at the same cuts before and after this change.
Exporting one of those files again can lose another picture. Very short
keyboard trims in a sequence with speed changes can also leave out the
middle shot. This change leaves export timing, keyboard
controls and the minimum drag duration alone.

The Quickstart recommends FFmpeg 9.0.2 or later. At 60 fps, the same
drag on 7.1.5 used to start one frame early and include frames 122–318.
It now starts on the requested frame 123 but ends at 317. With 9.0.2
it keeps the requested frames 123–318. Frame numbers start at zero.
The recommendation leaves the installer and the minimum version unchanged.
