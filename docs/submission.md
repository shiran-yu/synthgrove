# SynthGrove: AWS Builder Center Submission

## Project name

SynthGrove

## One-sentence description

SynthGrove is a browser synthesizer studio where creators can play, morph, search by timbre, and export sounds while PostgreSQL preserves each patch’s editable family history.

## Category

#personal-expression

## Live app

**Verified live preview, not production:** https://preview-dpso--synthgrove.amplify.app

Production deployment is pending AWS reauthentication.

## Public repository

https://github.com/shiran-yu/synthgrove

## Article

### A sound should not become a dead end when it is shared

A synth patch is easy to hear and surprisingly hard to share. Export a WAV and the sound survives, but the instrument behind it is gone. Share a preset and the knobs survive, but the recipient may need the same DAW and paid plugin before they can hear anything. Repeated tweaks also overwrite useful intermediate states, leaving filenames as the only record of an idea’s development. Finding it later means guessing whether it was called “warm lead” or “final bass.”

SynthGrove started from those connected frustrations. An editable sound should be playable from a link, its history should be something you can hear, and searching a library should involve the character of the sound rather than only its name.

### Why this matters

This problem matters to people who make and teach with limited hardware, software budgets, or access to a particular workstation. Two design personas kept the scope concrete: Maya, a solo indie game sound designer, and Sam, a music-technology teacher using school Chromebooks. They are not interviewed users. No external creator or classroom study has been completed, so I claim no validated outcomes or adoption.

The intended impact is to reduce friction between hearing an idea, changing it, sharing it, and tracing its origin. A browser cannot replace every production tool, but it is useful common ground when installability and editability matter.

### What I built

SynthGrove opens as a playable synthesizer without requiring sign-in. A visitor can start with one of 15 curated starter patches arranged across 3 SoundTrees, play with a computer keyboard or the on-screen controls, and shape the sound while the sequencer runs. A and B patches can be morphed continuously, making comparison an audible act instead of two disconnected lists of settings.

Saving a fork grows a genealogy rather than merely adding another filename. PostgreSQL `ltree` stores each patch’s ancestry path, and the lineage player interpolates across generations so the listener can hear the design evolve. When the result needs to leave the browser, SynthGrove exports full-effects, 16-bit stereo PCM WAV in loop or one-shot form, plus Standard MIDI clips. The audio and both export formats are produced client-side.

Discovery uses the same principle. Timbre Atlas combines PostgreSQL text and typo-tolerant search with acoustic similarity. Better Auth protects accounts, while invite-gated studios use PostgreSQL Row-Level Security to separate private collaboration. Studios synchronize through database-backed save and reload flows, not real-time multi-cursor editing.

### The aha moment

The real aha moment was realizing that “search by ear” did not require an audio upload, an external embedding service, or a cloud AI call. SynthGrove already knows every patch parameter and already contains the synthesizer. It can therefore render a consistent acoustic probe locally, analyze that signal in the browser, and derive a mean-centered, L2-normalized 32-dimensional vector from the sound itself.

That changed the architecture and the product. Instead of relying on creator-supplied metadata, I could compare patches through `pgvector` using a representation produced by the instrument. The browser handles signal processing; PostgreSQL handles similarity and hybrid retrieval. Exact scans suffice for the 15-patch starter catalog, and the project does not claim every text-search operation is index-backed under RLS. The instrument could supply its own searchable representation without a separate inference pipeline.

### A resource and a practical tip

The most useful resource was the official AWS Agent Toolkit `aws-amplify` v3 skill. I installed it and used its guidance around Amplify Gen 3, managed Better Auth, the PostgREST-compatible data API, migrations, and deployment. The AWS Amplify pricing documentation was equally important because it made cost a design constraint from the beginning rather than an afterthought.

My practical tip is to test authorization as a product workflow, not just as a configuration review. SynthGrove uses security-invoker read functions, narrowly scoped write functions, and RLS policies. The automated checks exercise ownership, cross-studio isolation, and attempted data exfiltration. Those adversarial cases taught me more than simply confirming that a policy existed.

### What I learned and would change

I initially treated the local PostgreSQL mirror and the managed cloud database as more interchangeable than they are. Local development and tests use PGlite running PostgreSQL 19 compiled to WebAssembly; the verified cloud preview uses Aurora PostgreSQL 17.9. They run the same migrations, but that does not make them the same environment. I would deploy to the cloud earlier and maintain the local/cloud distinction in every compatibility note from the first migration onward.

I would also involve external creators earlier. Tests can establish that a fork persists or a WAV contains stereo audio, but not whether a sound designer values the genealogy or a teacher can use it in a lesson. Those questions remain open; the next useful evidence would come from pre-declared creator tasks rather than more interface polish.

The current result is a verified live preview, not a production deployment. All 10 tests pass, and the local production-bundle E2E audit covers 7 beats with 11 checks, including playback, morphing, genealogy, search, and export. Production deployment is pending AWS reauthentication.

### What it costs to run

SynthGrove is designed for the AWS Amplify Basic plan at $0 per month. Its finite allowances include 100 BCU-hours and 1 GB of database storage per backend. When an allowance is exhausted, the affected resource pauses rather than generating Amplify charges. An active backend does not sleep between ordinary requests. After 7 consecutive days of total inactivity across branches, Basic pauses the backend and preserves its data until it is resumed.

Keeping synthesis, acoustic-vector computation, and WAV/MIDI rendering in the browser avoids a separate cloud AI inference bill and removes the need for paid audio-object storage in this version. The tradeoff is that arbitrary external sample importing is out of scope. SynthGrove’s current cost story is therefore deliberate: a small PostgreSQL footprint for editable patch data, client-side audio work, and clear pauses instead of surprise Amplify billing.

## Demo video

**Local asset:** 104.5-second captioned MP4 with TTS narration.

**Hosting URL:** pending owner upload

**Description:** A concise, captioned SynthGrove walkthrough with TTS narration, showing how a sound can be played, morphed, traced through its genealogy, discovered by timbre, and exported from the browser. At 104.5 seconds, the local video is within the three-minute limit. It is a local demo asset, not a claim of public video availability.

## Submission checklist

### Package checks

- [x] Project name, one-sentence description, category, live-preview URL, and public repository URL are included.
- [x] The problem-first article covers overview, impact, aha moment, resource and tip, lessons and changes, and running cost within 700–1000 words.
- [x] The current app is identified as a verified live preview, not production.
- [x] Maya and Sam are identified only as design personas; no external creator validation is claimed.
- [x] The demo-video hosting URL is marked “pending owner upload” and no hosting URL has been invented.

### Owner actions before submitting

- [ ] Reauthenticate AWS, complete production deployment, and verify the final app URL in a signed-out browser. Until then, describe the supplied URL only as the verified live preview.
- [ ] Confirm the repository URL opens signed out and follow its README setup instructions from a fresh clone.
- [ ] Select `#personal-expression`, paste the prepared fields, and check that Builder Center preserves the article’s complete text.
- [ ] Include proof that the official AWS Agent Toolkit `aws-amplify` v3 skill was installed and used to build the app.
- [ ] Upload the local 104.5-second MP4, replace “pending owner upload” with its real hosted URL, and verify captions, TTS narration, and signed-out playback.
- [ ] Confirm that the public app, repository, Agent Toolkit evidence, article, and demo video all show the same project and current feature set before submitting.
