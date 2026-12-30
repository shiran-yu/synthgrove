# SynthGrove: AWS Builder Center Submission

## Project name

SynthGrove

## One-sentence description

SynthGrove is a browser synthesizer studio where creators play, morph, search by timbre, and export stereo audio while PostgreSQL preserves every sound's editable family tree.

## Category

#personal-expression

## Live app

https://synthgrove.amplify.app/

## Public repository

https://github.com/shiran-yu/synthgrove

## Demo video

https://youtu.be/PVpHziqVwk8 (Public YouTube 4K60 walkthrough on `@artran`, under 2m40s, description starting with `#AWSAmplifyCompetition`; replaces the earlier GitHub release file.)

## Article

Sharing a synthesizer patch usually forces an awkward tradeoff. Export a WAV file and anyone can listen to the result, but the instrument behind the sound disappears. Share a preset file instead and the knobs survive, yet the person opening it often hits a missing-plugin wall because they do not own the same DAW or paid synthesizer, or they are working on a locked-down laptop or school Chromebook. Even on your own machine, sound design leaves a trail of overwritten states and cryptic filenames until you can no longer remember how a warm bass turned into a gritty lead or where an earlier take went.

I built SynthGrove for the Personal Expression category (#personal-expression) to test a different workflow where the instrument lives inside the link. Open the live application at https://synthgrove.amplify.app/ and you land directly in a playable browser synthesizer with no sign-in wall. Fifteen curated starter patches arranged across three multi-generation SoundTrees are ready to play immediately through a computer keyboard, an on-screen keyboard, or a sixteen-step sequencer. You can sweep the filter, shape the envelopes, morph continuously between any two patches by ear, and export full-effects 16-bit stereo PCM WAV files (in loop or one-shot mode) or Standard MIDI clips directly from the browser. Every sound synthesis step and WAV/MIDI export runs locally in the browser using the Web Audio API and client-side DSP.

When a tweak is worth keeping, forking it does not just save another isolated filename. SynthGrove stores each patch's ancestry in PostgreSQL using the ltree extension, along with a ranked summary of the parameter changes from parent to child. Switching to the Patch Tree view shows the full branch visually and lets you press Play Evolution to morph the live synthesizer continuously from the root patch through every descendant generation. For collaboration, signed-in creators can open invite-only private studios protected by AWS Amplify Gen 3's managed Better Auth and PostgreSQL Row-Level Security. Studios synchronize through database-backed save and reload flows rather than live multi-cursor editing, and outsiders receive zero rows from private rooms.

The turning point in the build was realizing that searching a synth library by ear did not require uploading audio recordings or paying for an external cloud embedding model. Because the browser already holds the exact synthesizer parameters and the signal-processing engine, SynthGrove renders a deterministic one-second C4 acoustic probe on device through a Cytomic zero-delay-feedback state-variable filter and a Radix-2 FFT. That local pass takes roughly six milliseconds warm in Node and measured around 6.1 to 6.3 milliseconds in live Chromium, producing a mean-centered, L2-normalized 32-dimensional acoustic vector at zero cloud AI cost. PostgreSQL then compares those vectors with pgvector cosine distance and blends them with full-text tsvector and typo-tolerant pg_trgm search in Timbre Atlas, so searching a misspelled word like "rezonant" still surfaces Acid Resonant Lead at the top alongside its sonic match score.

The single most helpful resource during development was the official AWS Agent Toolkit aws-amplify v3 skill. Installing it early shaped the architecture around AWS Amplify Gen 3's actual primitives: static hosting with SPA fallback, managed Aurora PostgreSQL 17 with allowlisted extensions (vector 0.8.1, ltree 1.3, and pg_trgm 1.6), managed Better Auth, and the PostgREST-compatible Data API accessed through @aws-amplifygen3/backend-client-js. My practical tip for other builders is to treat Row-Level Security and database RPCs as an adversarial product workflow rather than a one-time checklist. Writing automated tests that actively attempt direct REST writes, zero-vector NaN poisoning, cross-studio fork exfiltration, and private-count leaks caught subtle permission gaps long before deployment, and running aws amplifygen3 db lint with performance-level checks verified zero catalog, RLS, and index findings against the live cloud preview database.

Looking back, two things stand out that I would approach differently next time. First, local automated tests run against PGlite (PostgreSQL 19 compiled to WebAssembly) so contributors without Docker can run the exact SQL migrations locally, while the live cloud backend runs managed Aurora PostgreSQL 17.9. Even when the same migration files apply cleanly to both, they are distinct engines with different query-planner behavior; deploying to cloud Aurora earlier and keeping local and cloud compatibility notes strictly separate from the first migration saves real confusion. Second, while automated suites verify DSP math, RLS boundaries, and browser flows, I have not yet run an external study with working musicians or music-technology teachers, so I make no claims about real-world adoption or classroom outcomes. Putting the live app in front of independent creators with concrete sound-design tasks would be the most valuable next step.

Cost was a first-class constraint from day one, and SynthGrove runs on the AWS Amplify Basic plan at $0 per month. The Basic plan includes finite free allowances—5 vCPU-hours and 400 GB-hours of hosting compute, 1 million requests, 100 GB of data transfer, 100 BCU-hours of backend compute, 1 GB of database storage, and AWS WAF with Shield Standard—and pauses resources rather than generating Amplify charges if an allowance is reached. Keeping audio synthesis, 32-dimensional acoustic probing, and stereo WAV/MIDI rendering completely client-side eliminates cloud AI inference bills and paid audio object storage, leaving PostgreSQL to store compact roughly 2 KB patch payloads and vectors (measured at 296 kB for the fifteen starter patches and 0.2011 BCU-hours across initial cloud deployment and verification). The deliberate tradeoff is that importing arbitrary external WAV samples is out of scope for this version, and on the Basic plan a backend pauses after seven consecutive days of total inactivity across branches until resumed, preserving all data.

You can play the live application at https://synthgrove.amplify.app/, explore the MIT-licensed source code and SQL migrations at https://github.com/shiran-yu/synthgrove, and watch the live-audio walkthrough at https://youtu.be/PVpHziqVwk8.
