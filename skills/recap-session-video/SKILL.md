---
name: recap-session-video
description: "Show what changed in this chat in a short subtitled slide video, with waiting decisions as text."
disable-model-invocation: true
---

# Recap the session in a video

Use [Recap the current session](../recap-current-session/SKILL.md) for scoped evidence, plain language, and decision items. Set the baseline to the last user message before this request, not before an earlier Ketchup. Replace Ketchup's recap and visuals with one short silent landscape video. Writing and rendering that video in a task-owned location outside the repository is the only exception to the read-only rule. Don't run new product work, record a live screen, or install anything.

## Plan the slides

Review the actual available screenshots, recordings, diffs, or data rather than the chat's prose about them. Write the point the user should leave with and one line per proposed slide. These are planning notes, not reply text. Keep at most ten slides. Drop any that don't change what the user knows.

Make each slide one picture with one point. Build on the preceding picture where possible. Use the same color and shape for the same meaning. Use arrows, highlights, or motion to show a dependency, a fix, or a change. Put short plain-language labels directly on the things they name. Keep text to the minimum: don't caption what the picture already shows or repeat facts across slides. Don't make slides out of bullet lists, status tables, or disconnected boxes.

Cover what came of each thing the user asked for, including relevant bugs fixed and what is done, running, failed, or not checked. Do not call something done while it still needs approval. If no capture exists for a visible change, label the missing capture and name the observed change. Never draw a screen that wasn't captured or invent a number.

Write one short spoken subtitle per slide, about ten words. Say what the picture means using only what that slide shows and without repeating labels. Reserve a fixed-height strip below the edge-to-edge picture for subtitles; don't cover the picture or put other text in the strip.

## Render locally and check the export

One practical no-install route uses an already available [owned browser tab](../browser/SKILL.md) and local FFmpeg with its `libvpx-vp9` encoder. Check availability only when running the skill. Use another already available local compositor and encoder only if you can produce and verify equivalent slide frames. Neither route needs an account, a paid API, or a screen recording.

1. Make a self-contained local HTML or SVG slide canvas, for example 1280 by 720 pixels with a fixed lower subtitle strip. Use only existing, authorized evidence. Rasterize the canvas at its exact dimensions to one PNG per held slide. Use the owned browser's viewport capture of the authored document, not the browser chrome or a real app. Burn the subtitle into that PNG. Keep it visible through the entire hold.
2. Build a numbered PNG sequence starting at `frame-000000.png`, at 30 frames per second. For a slide adding `n` words, repeat its held PNG for at least `ceil(30 × n / 3)` frames. Count its subtitle plus every new or changed word on the slide; on the first slide count all authored words. Ignore words inside screenshots. Use longer holds when needed for comfortable reading. Between holds, render a few new canvas frames moving or fading between the two pictures (for instance, nine frames at fractions `1/10` through `9/10`). Keep the subtitle strip in place. Don't count motion frames as hold time. Use an available filesystem API to copy or link identical hold frames in the scratch directory; render only distinct frames.
3. From the scratch directory, encode the sequence and compare the decoded frames against the source sequence. These commands use lossless VP9 and the same pixel format on both sides so the frame digest can compare the exact decoded picture:

   ```sh
   ffmpeg -n -framerate 30 -start_number 0 -i frame-%06d.png \
     -an -c:v libvpx-vp9 -lossless 1 -pix_fmt yuv420p ketchup.webm
   ffmpeg -n -framerate 30 -start_number 0 -i frame-%06d.png \
     -vf format=yuv420p -f framemd5 source-frames.txt
   ffmpeg -n -i ketchup.webm -an -vf format=yuv420p -fps_mode passthrough \
     -f framemd5 decoded-frames.txt
   ```

4. Compare the ordered digest columns (not the file headers or timestamps). For each slide, match its held frame digest at its scheduled place in the decoded file. Count the consecutive matching frames within that hold. Check that the exported frame timestamps advance at 30 frames per second, allowing for time-base rounding, before dividing the count by 30. Confirm the reading-time floor without counting motion. If using a lossy encoder instead, compare the decoded frames to reference images at the scheduled hold positions and check the boundaries; don't use a freeze detector that can count faint transition frames as holds. Inspect at least one decoded frame per slide at chat playback size. Check subtitle legibility, clipping, subtitle placement, and the transitions in the actual export. Fix and rerender any failed check.

## Reply

Open with Ketchup's sentence about what waits on the user. Embed the verified video when the client supports playback; otherwise give a link to the actual playable artifact. Then give at most one line of remaining agent-owned work and the waiting decision items as text. Use the exact option names from the video, without repeating facts it already shows unless they are needed to decide.

When there is no news, don't manufacture a video. If rendering or verification fails, state the specific failure in one line and give just the waiting decisions. Do not claim or link a verified video that doesn't exist.
