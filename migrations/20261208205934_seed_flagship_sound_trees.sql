-- seed flagship sound trees
-- Deterministic migration-seeded forest of 15 curated patches across 3 multi-generation ltree trees.
-- Each 32-D acoustic_vec and 6-axis timbre_axes is computed directly from SynthGrove DSP physics.

insert into public.patches (
  id, slug, owner_id, author_name, title, description, category, tags,
  parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
  params, param_diff, acoustic_vec, timbre_axes, play_count, fork_count, star_count
) values (
  '11111111-1111-4111-8111-111111110001'::uuid,
  'analog-horizon',
  'system:synthgrove',
  'Maya Chen',
  'Analog Horizon',
  'Dual-detuned sawtooth foundation with sub-octave reinforcement and gentle filter bloom. Built as the starter root for an indie sci-fi soundtrack.',
  'bass',
  array['analog', 'warm', 'saw', 'prophet', 'bassline']::text[],
  null,
  '11111111-1111-4111-8111-111111110001'::uuid,
  extensions.text2ltree('analog_horizon'),
  0,
  null,
  true,
  true,
  '{"osc1Wave":"sawtooth","osc1Detune":-7,"osc1Level":0.78,"osc2Wave":"sawtooth","osc2Semi":0,"osc2Detune":8,"osc2Level":0.65,"subLevel":0.45,"fmIndex":0,"fmRatio":1,"noiseLevel":0.02,"filterType":"lowpass","filterCutoff":680,"filterResonance":2.2,"filterEnvAmount":1950,"ampAttack":0.012,"ampDecay":0.42,"ampSustain":0.52,"ampRelease":0.38,"fltAttack":0.008,"fltDecay":0.34,"fltSustain":0.25,"lfoRate":0.6,"lfoDepth":0.14,"lfoTarget":"cutoff","drive":0.28,"chorusDepth":0.32,"delayTime":0.33,"delayFeedback":0.24,"delayMix":0.14,"reverbDecay":1.5,"reverbMix":0.18,"masterGain":0.72,"bpm":112,"swing":0.08,"steps":[{"active":true,"note":45,"velocity":0.95,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":45,"velocity":0.68,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":48,"velocity":0.85,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":52,"velocity":0.82,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":43,"velocity":0.92,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":43,"velocity":0.65,"accent":false},{"active":true,"note":45,"velocity":0.75,"accent":false},{"active":true,"note":48,"velocity":0.88,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":50,"velocity":0.78,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false}]}'::jsonb,
  '{}'::jsonb,
  '[-0.201616,0.362503,-0.225072,0.28557,-0.025347,0.015636,0.001538,-0.064689,-0.048753,-0.106274,-0.112842,-0.089303,0.221026,0.195725,0.36073,0.015994,0.244237,-0.118115,-0.082263,0.023247,0.009344,-0.025793,0.438939,0.05468,-0.018386,-0.106996,-0.167477,-0.089106,0.211861,-0.2001,-0.142472,-0.091763]'::extensions.vector(32),
  '{"warmth":61,"brightness":44,"punch":79,"shimmer":18,"grit":25,"space":32,"atlasX":-0.23,"atlasY":-0.435}'::jsonb,
  0,
  2,
  0
) on conflict (id) do nothing;

insert into public.patches (
  id, slug, owner_id, author_name, title, description, category, tags,
  parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
  params, param_diff, acoustic_vec, timbre_axes, play_count, fork_count, star_count
) values (
  '11111111-1111-4111-8111-111111110002'::uuid,
  'neon-sub-pluck',
  'system:synthgrove',
  'Devon Ortiz',
  'Neon Sub Pluck',
  'Tightened amp and filter decay with an octave-up triangle harmonic layer for snappy arpeggiated basslines.',
  'pluck',
  array['pluck', 'sub', 'punchy', 'synthwave', 'tight']::text[],
  '11111111-1111-4111-8111-111111110001'::uuid,
  '11111111-1111-4111-8111-111111110001'::uuid,
  extensions.text2ltree('analog_horizon.neon_sub_pluck'),
  1,
  null,
  true,
  true,
  '{"osc1Wave":"sawtooth","osc1Detune":-7,"osc1Level":0.78,"osc2Wave":"triangle","osc2Semi":12,"osc2Detune":8,"osc2Level":0.42,"subLevel":0.68,"fmIndex":0,"fmRatio":1,"noiseLevel":0.02,"filterType":"lowpass","filterCutoff":420,"filterResonance":3.6,"filterEnvAmount":3200,"ampAttack":0.004,"ampDecay":0.22,"ampSustain":0.14,"ampRelease":0.2,"fltAttack":0.008,"fltDecay":0.16,"fltSustain":0.05,"lfoRate":0.6,"lfoDepth":0.14,"lfoTarget":"cutoff","drive":0.34,"chorusDepth":0.32,"delayTime":0.25,"delayFeedback":0.34,"delayMix":0.22,"reverbDecay":1.5,"reverbMix":0.12,"masterGain":0.72,"bpm":120,"swing":0.08,"steps":[{"active":true,"note":41,"velocity":0.95,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":53,"velocity":0.72,"accent":false},{"active":true,"note":41,"velocity":0.65,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":48,"velocity":0.82,"accent":false},{"active":true,"note":45,"velocity":0.78,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":43,"velocity":0.95,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":55,"velocity":0.74,"accent":false},{"active":true,"note":43,"velocity":0.65,"accent":false},{"active":true,"note":48,"velocity":0.85,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":50,"velocity":0.9,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false}]}'::jsonb,
  '{"filterCutoff":{"from":680,"to":420},"filterResonance":{"from":2.2,"to":3.6},"reverbMix":{"from":0.18,"to":0.12},"drive":{"from":0.28,"to":0.34},"osc2Wave":{"from":"sawtooth","to":"triangle"},"osc2Semi":{"from":0,"to":12},"delayMix":{"from":0.14,"to":0.22},"ampRelease":{"from":0.38,"to":0.2},"subLevel":{"from":0.45,"to":0.68},"filterEnvAmount":{"from":1950,"to":3200},"ampDecay":{"from":0.42,"to":0.22},"ampSustain":{"from":0.52,"to":0.14},"bpm":{"from":112,"to":120}}'::jsonb,
  '[-0.210602,0.384147,-0.183879,0.1258,0.192233,-0.154577,-0.176846,-0.096748,-0.054636,-0.124338,-0.109691,-0.102004,0.215488,0.192403,0.340132,0.159899,0.240092,-0.182822,-0.128974,-0.087994,0.038276,-0.069829,0.315904,0.027441,-0.061884,-0.114309,-0.164635,-0.01372,0.230761,-0.232203,-0.124048,-0.04779]'::extensions.vector(32),
  '{"warmth":69,"brightness":40,"punch":86,"shimmer":18,"grit":29,"space":27,"atlasX":-0.392,"atlasY":-0.584}'::jsonb,
  0,
  1,
  0
) on conflict (id) do nothing;

insert into public.patches (
  id, slug, owner_id, author_name, title, description, category, tags,
  parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
  params, param_diff, acoustic_vec, timbre_axes, play_count, fork_count, star_count
) values (
  '11111111-1111-4111-8111-111111110003'::uuid,
  'acid-resonant-lead',
  'system:synthgrove',
  'Kira Lindholm',
  'Acid Resonant Lead',
  'Pushed filter resonance into squelch territory with heavy analog waveshaper drive and tempo-synced delay.',
  'lead',
  array['acid', '303', 'resonant', 'grit', 'techno']::text[],
  '11111111-1111-4111-8111-111111110002'::uuid,
  '11111111-1111-4111-8111-111111110001'::uuid,
  extensions.text2ltree('analog_horizon.neon_sub_pluck.acid_resonant_lead'),
  2,
  null,
  true,
  true,
  '{"osc1Wave":"sawtooth","osc1Detune":-7,"osc1Level":0.78,"osc2Wave":"square","osc2Semi":0,"osc2Detune":5,"osc2Level":0.35,"subLevel":0.25,"fmIndex":0,"fmRatio":1,"noiseLevel":0.02,"filterType":"lowpass","filterCutoff":950,"filterResonance":11.4,"filterEnvAmount":4800,"ampAttack":0.004,"ampDecay":0.26,"ampSustain":0.28,"ampRelease":0.2,"fltAttack":0.008,"fltDecay":0.21,"fltSustain":0.05,"lfoRate":3.4,"lfoDepth":0.28,"lfoTarget":"cutoff","drive":0.74,"chorusDepth":0.18,"delayTime":0.23,"delayFeedback":0.44,"delayMix":0.3,"reverbDecay":1.5,"reverbMix":0.12,"masterGain":0.72,"bpm":128,"swing":0.14,"steps":[{"active":true,"note":48,"velocity":0.95,"accent":true},{"active":true,"note":48,"velocity":0.6,"accent":false},{"active":true,"note":60,"velocity":0.92,"accent":true},{"active":true,"note":51,"velocity":0.75,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":55,"velocity":0.88,"accent":true},{"active":true,"note":53,"velocity":0.7,"accent":false},{"active":true,"note":48,"velocity":0.68,"accent":false},{"active":true,"note":46,"velocity":0.92,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":58,"velocity":0.86,"accent":false},{"active":true,"note":53,"velocity":0.74,"accent":false},{"active":true,"note":55,"velocity":0.95,"accent":true},{"active":true,"note":51,"velocity":0.72,"accent":false},{"active":true,"note":50,"velocity":0.8,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false}]}'::jsonb,
  '{"filterCutoff":{"from":420,"to":950},"filterResonance":{"from":3.6,"to":11.4},"drive":{"from":0.34,"to":0.74},"osc2Wave":{"from":"triangle","to":"square"},"osc2Semi":{"from":12,"to":0},"chorusDepth":{"from":0.32,"to":0.18},"delayMix":{"from":0.22,"to":0.3},"subLevel":{"from":0.68,"to":0.25},"filterEnvAmount":{"from":3200,"to":4800},"ampDecay":{"from":0.22,"to":0.26},"ampSustain":{"from":0.14,"to":0.28},"lfoDepth":{"from":0.14,"to":0.28},"lfoRate":{"from":0.6,"to":3.4},"bpm":{"from":120,"to":128}}'::jsonb,
  '[-0.120651,0.117415,-0.206109,0.243076,-0.090367,-0.10615,0.072866,-0.11088,-0.023628,0.167412,0.040911,0.051465,0.272625,0.218099,0.415787,0.11752,0.207894,0.125354,0.054347,0.031755,-0.000296,0.219093,0.341297,0.000358,-0.061209,0.028635,-0.142556,0.344509,0.199814,-0.201063,-0.069298,0.188292]'::extensions.vector(32),
  '{"warmth":48,"brightness":53,"punch":81,"shimmer":18,"grit":61,"space":31,"atlasX":0.068,"atlasY":-0.472}'::jsonb,
  0,
  0,
  0
) on conflict (id) do nothing;

insert into public.patches (
  id, slug, owner_id, author_name, title, description, category, tags,
  parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
  params, param_diff, acoustic_vec, timbre_axes, play_count, fork_count, star_count
) values (
  '11111111-1111-4111-8111-111111110004'::uuid,
  'midnight-horizon-pad',
  'system:synthgrove',
  'Sam Patel',
  'Midnight Horizon Pad',
  'Opened the attack and release into a wide fifth-interval stereo pad drenched in chorus and 4-second hall reverb.',
  'pad',
  array['pad', 'lush', 'ambient', 'chorus', 'fifth']::text[],
  '11111111-1111-4111-8111-111111110001'::uuid,
  '11111111-1111-4111-8111-111111110001'::uuid,
  extensions.text2ltree('analog_horizon.midnight_horizon_pad'),
  1,
  null,
  true,
  true,
  '{"osc1Wave":"sawtooth","osc1Detune":-16,"osc1Level":0.78,"osc2Wave":"sawtooth","osc2Semi":7,"osc2Detune":17,"osc2Level":0.58,"subLevel":0.32,"fmIndex":0,"fmRatio":1,"noiseLevel":0.02,"filterType":"lowpass","filterCutoff":1180,"filterResonance":1.4,"filterEnvAmount":900,"ampAttack":0.82,"ampDecay":1.4,"ampSustain":0.82,"ampRelease":2.35,"fltAttack":0.95,"fltDecay":1.6,"fltSustain":0.65,"lfoRate":0.32,"lfoDepth":0.34,"lfoTarget":"cutoff","drive":0.15,"chorusDepth":0.82,"delayTime":0.46,"delayFeedback":0.46,"delayMix":0.34,"reverbDecay":4.1,"reverbMix":0.64,"masterGain":0.72,"bpm":84,"swing":0.08,"steps":[{"active":true,"note":57,"velocity":0.85,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":60,"velocity":0.8,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":64,"velocity":0.85,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":62,"velocity":0.78,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false}]}'::jsonb,
  '{"filterCutoff":{"from":680,"to":1180},"filterResonance":{"from":2.2,"to":1.4},"ampAttack":{"from":0.012,"to":0.82},"reverbMix":{"from":0.18,"to":0.64},"drive":{"from":0.28,"to":0.15},"osc2Semi":{"from":0,"to":7},"chorusDepth":{"from":0.32,"to":0.82},"delayMix":{"from":0.14,"to":0.34},"ampRelease":{"from":0.38,"to":2.35},"subLevel":{"from":0.45,"to":0.32},"filterEnvAmount":{"from":1950,"to":900},"ampDecay":{"from":0.42,"to":1.4},"ampSustain":{"from":0.52,"to":0.82},"lfoDepth":{"from":0.14,"to":0.34},"lfoRate":{"from":0.6,"to":0.32},"reverbDecay":{"from":1.5,"to":4.1},"bpm":{"from":112,"to":84}}'::jsonb,
  '[-0.118831,0.307047,-0.177773,0.203396,0.260774,0.10489,0.097056,0.107684,-0.038586,-0.106401,-0.121023,-0.117575,0.132901,0.094368,0.09139,0.036428,-0.299501,-0.225327,0.079732,0.380517,0.29047,0.038746,0.355737,0.053882,0.152241,-0.10562,-0.13837,-0.109099,-0.186453,0.110191,0.067263,-0.131596]'::extensions.vector(32),
  '{"warmth":55,"brightness":44,"punch":36,"shimmer":40,"grit":14,"space":71,"atlasX":-0.149,"atlasY":0.726}'::jsonb,
  0,
  1,
  0
) on conflict (id) do nothing;

insert into public.patches (
  id, slug, owner_id, author_name, title, description, category, tags,
  parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
  params, param_diff, acoustic_vec, timbre_axes, play_count, fork_count, star_count
) values (
  '11111111-1111-4111-8111-111111110005'::uuid,
  'dub-horizon-stab',
  'system:synthgrove',
  'Toby Mensah',
  'Dub Horizon Stab',
  'Carved the Midnight Pad through a resonant bandpass filter and ping-pong dub delay for classic off-beat chord stabs.',
  'keys',
  array['dub', 'chord', 'bandpass', 'delay', 'echo']::text[],
  '11111111-1111-4111-8111-111111110004'::uuid,
  '11111111-1111-4111-8111-111111110001'::uuid,
  extensions.text2ltree('analog_horizon.midnight_horizon_pad.dub_horizon_stab'),
  2,
  null,
  true,
  true,
  '{"osc1Wave":"square","osc1Detune":-16,"osc1Level":0.78,"osc2Wave":"sawtooth","osc2Semi":7,"osc2Detune":17,"osc2Level":0.58,"subLevel":0.32,"fmIndex":0,"fmRatio":1,"noiseLevel":0.02,"filterType":"bandpass","filterCutoff":1450,"filterResonance":4.8,"filterEnvAmount":2400,"ampAttack":0.008,"ampDecay":0.24,"ampSustain":0.08,"ampRelease":0.35,"fltAttack":0.006,"fltDecay":0.22,"fltSustain":0.1,"lfoRate":0.32,"lfoDepth":0.34,"lfoTarget":"cutoff","drive":0.42,"chorusDepth":0.82,"delayTime":0.375,"delayFeedback":0.64,"delayMix":0.56,"reverbDecay":3.4,"reverbMix":0.48,"masterGain":0.72,"bpm":118,"swing":0.18,"steps":[{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":57,"velocity":0.95,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":60,"velocity":0.78,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":64,"velocity":0.92,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":62,"velocity":0.72,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false}]}'::jsonb,
  '{"filterType":{"from":"lowpass","to":"bandpass"},"filterCutoff":{"from":1180,"to":1450},"filterResonance":{"from":1.4,"to":4.8},"ampAttack":{"from":0.82,"to":0.008},"reverbMix":{"from":0.64,"to":0.48},"drive":{"from":0.15,"to":0.42},"osc1Wave":{"from":"sawtooth","to":"square"},"delayMix":{"from":0.34,"to":0.56},"ampRelease":{"from":2.35,"to":0.35},"filterEnvAmount":{"from":900,"to":2400},"ampDecay":{"from":1.4,"to":0.24},"ampSustain":{"from":0.82,"to":0.08},"reverbDecay":{"from":4.1,"to":3.4},"bpm":{"from":84,"to":118}}'::jsonb,
  '[-0.049027,-0.035987,-0.154973,-0.040305,-0.066705,0.0788,0.091512,0.260578,0.328658,0.328658,0.117846,0.243345,0.219156,0.162056,0.328658,0.06225,0.164329,-0.008113,0.028631,0.10835,0.185239,0.328658,0.300487,-0.085368,0.093205,0.26697,-0.112683,0.033949,0.149978,-0.073185,0.084903,0.000783]'::extensions.vector(32),
  '{"warmth":41,"brightness":65,"punch":83,"shimmer":56,"grit":38,"space":59,"atlasX":0.325,"atlasY":0.104}'::jsonb,
  0,
  0,
  0
) on conflict (id) do nothing;

insert into public.patches (
  id, slug, owner_id, author_name, title, description, category, tags,
  parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
  params, param_diff, acoustic_vec, timbre_axes, play_count, fork_count, star_count
) values (
  '22222222-2222-4222-8222-222222220001'::uuid,
  'glass-spire',
  'system:synthgrove',
  'Maya Chen',
  'Glass Spire',
  'Pure 3.5:1 FM metallic bell rooted in a clean sine carrier. Ideal starting point for shimmering game chimes and ambient keys.',
  'keys',
  array['fm', 'bell', 'glass', 'crystal', 'bright']::text[],
  null,
  '22222222-2222-4222-8222-222222220001'::uuid,
  extensions.text2ltree('glass_spire'),
  0,
  null,
  true,
  true,
  '{"osc1Wave":"sine","osc1Detune":-4,"osc1Level":0.86,"osc2Wave":"triangle","osc2Semi":12,"osc2Detune":5,"osc2Level":0.35,"subLevel":0,"fmIndex":260,"fmRatio":3.5,"noiseLevel":0.03,"filterType":"lowpass","filterCutoff":5600,"filterResonance":1.2,"filterEnvAmount":2200,"ampAttack":0.005,"ampDecay":1.15,"ampSustain":0.18,"ampRelease":1.65,"fltAttack":0.004,"fltDecay":0.65,"fltSustain":0.28,"lfoRate":1.4,"lfoDepth":0.12,"lfoTarget":"fm","drive":0.04,"chorusDepth":0.45,"delayTime":0.36,"delayFeedback":0.42,"delayMix":0.32,"reverbDecay":3.6,"reverbMix":0.52,"masterGain":0.74,"bpm":104,"swing":0,"steps":[{"active":true,"note":64,"velocity":0.9,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":71,"velocity":0.74,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":76,"velocity":0.86,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":74,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":71,"velocity":0.82,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":67,"velocity":0.78,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":69,"velocity":0.88,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":74,"velocity":0.72,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false}]}'::jsonb,
  '{}'::jsonb,
  '[-0.230483,-0.208753,-0.277353,0.271571,0.010503,-0.109489,-0.131898,-0.217188,-0.187017,-0.187764,-0.154511,-0.135276,0.12587,0.087541,0.099311,0.04454,0.232265,-0.09014,-0.107659,0.076435,0.143889,-0.130378,0.424713,-0.138395,-0.116828,-0.184628,0.224154,-0.135786,0.220348,0.027125,-0.083228,-0.197038]'::extensions.vector(32),
  '{"warmth":25,"brightness":61,"punch":83,"shimmer":45,"grit":9,"space":69,"atlasX":0.487,"atlasY":0.162}'::jsonb,
  0,
  2,
  0
) on conflict (id) do nothing;

insert into public.patches (
  id, slug, owner_id, author_name, title, description, category, tags,
  parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
  params, param_diff, acoustic_vec, timbre_axes, play_count, fork_count, star_count
) values (
  '22222222-2222-4222-8222-222222220002'::uuid,
  'save-point-chime',
  'system:synthgrove',
  'Maya Chen',
  'Save-Point Chime',
  'Raised FM ratio to 4.0 with an octave+fifth overtone and gentle vibrato — designed for RPG checkpoint & relic pickups.',
  'fx',
  array['game-sfx', 'chime', 'rpg', 'sparkle', 'bright']::text[],
  '22222222-2222-4222-8222-222222220001'::uuid,
  '22222222-2222-4222-8222-222222220001'::uuid,
  extensions.text2ltree('glass_spire.save_point_chime'),
  1,
  null,
  true,
  true,
  '{"osc1Wave":"sine","osc1Detune":-4,"osc1Level":0.86,"osc2Wave":"triangle","osc2Semi":19,"osc2Detune":5,"osc2Level":0.35,"subLevel":0,"fmIndex":380,"fmRatio":4,"noiseLevel":0.03,"filterType":"lowpass","filterCutoff":8400,"filterResonance":1.2,"filterEnvAmount":2200,"ampAttack":0.004,"ampDecay":0.72,"ampSustain":0.06,"ampRelease":1.3,"fltAttack":0.004,"fltDecay":0.65,"fltSustain":0.28,"lfoRate":5.5,"lfoDepth":0.18,"lfoTarget":"pitch","drive":0.04,"chorusDepth":0.6,"delayTime":0.22,"delayFeedback":0.5,"delayMix":0.4,"reverbDecay":3.9,"reverbMix":0.58,"masterGain":0.74,"bpm":126,"swing":0,"steps":[{"active":true,"note":72,"velocity":0.9,"accent":true},{"active":true,"note":76,"velocity":0.84,"accent":false},{"active":true,"note":79,"velocity":0.88,"accent":false},{"active":true,"note":84,"velocity":0.96,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":79,"velocity":0.65,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":74,"velocity":0.85,"accent":false},{"active":true,"note":77,"velocity":0.8,"accent":false},{"active":true,"note":81,"velocity":0.86,"accent":false},{"active":true,"note":86,"velocity":0.95,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false}]}'::jsonb,
  '{"filterCutoff":{"from":5600,"to":8400},"fmIndex":{"from":260,"to":380},"reverbMix":{"from":0.52,"to":0.58},"osc2Semi":{"from":12,"to":19},"chorusDepth":{"from":0.45,"to":0.6},"delayMix":{"from":0.32,"to":0.4},"ampRelease":{"from":1.65,"to":1.3},"ampDecay":{"from":1.15,"to":0.72},"ampSustain":{"from":0.18,"to":0.06},"lfoDepth":{"from":0.12,"to":0.18},"lfoRate":{"from":1.4,"to":5.5},"lfoTarget":{"from":"fm","to":"pitch"},"fmRatio":{"from":3.5,"to":4},"reverbDecay":{"from":3.6,"to":3.9},"bpm":{"from":104,"to":126}}'::jsonb,
  '[-0.208128,-0.242611,-0.192883,0.244048,-0.343308,0.026631,-0.086899,-0.194892,-0.144395,-0.162784,-0.137537,-0.11845,0.127779,0.09568,0.08667,0.009775,0.208725,-0.173526,0.071833,0.099948,0.088526,-0.066853,0.375247,-0.124248,-0.158025,-0.156404,0.360465,-0.122024,0.200613,0.011778,-0.013915,-0.177068]'::extensions.vector(32),
  '{"warmth":23,"brightness":69,"punch":81,"shimmer":63,"grit":9,"space":65,"atlasX":0.622,"atlasY":0.25}'::jsonb,
  0,
  1,
  0
) on conflict (id) do nothing;

insert into public.patches (
  id, slug, owner_id, author_name, title, description, category, tags,
  parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
  params, param_diff, acoustic_vec, timbre_axes, play_count, fork_count, star_count
) values (
  '22222222-2222-4222-8222-222222220003'::uuid,
  'prism-shimmer-arp',
  'system:synthgrove',
  'Elena Novak',
  'Prism Shimmer Arp',
  'Shortened the Save-Point Chime into a razor-crisp 16th-note crystalline arpeggio with stereo ping-pong echoes.',
  'arp',
  array['arp', 'crystalline', 'pluck', 'bright', 'melodic']::text[],
  '22222222-2222-4222-8222-222222220002'::uuid,
  '22222222-2222-4222-8222-222222220001'::uuid,
  extensions.text2ltree('glass_spire.save_point_chime.prism_shimmer_arp'),
  2,
  null,
  true,
  true,
  '{"osc1Wave":"triangle","osc1Detune":-4,"osc1Level":0.86,"osc2Wave":"sawtooth","osc2Semi":12,"osc2Detune":5,"osc2Level":0.46,"subLevel":0,"fmIndex":195,"fmRatio":2.5,"noiseLevel":0.03,"filterType":"lowpass","filterCutoff":4200,"filterResonance":3.2,"filterEnvAmount":3600,"ampAttack":0.004,"ampDecay":0.19,"ampSustain":0.12,"ampRelease":0.34,"fltAttack":0.004,"fltDecay":0.15,"fltSustain":0.28,"lfoRate":5.5,"lfoDepth":0.18,"lfoTarget":"pitch","drive":0.04,"chorusDepth":0.6,"delayTime":0.28,"delayFeedback":0.48,"delayMix":0.38,"reverbDecay":2.6,"reverbMix":0.36,"masterGain":0.74,"bpm":134,"swing":0.05,"steps":[{"active":true,"note":60,"velocity":0.9,"accent":true},{"active":true,"note":64,"velocity":0.75,"accent":false},{"active":true,"note":67,"velocity":0.8,"accent":false},{"active":true,"note":71,"velocity":0.88,"accent":false},{"active":true,"note":72,"velocity":0.95,"accent":true},{"active":true,"note":71,"velocity":0.76,"accent":false},{"active":true,"note":67,"velocity":0.72,"accent":false},{"active":true,"note":64,"velocity":0.7,"accent":false},{"active":true,"note":57,"velocity":0.9,"accent":true},{"active":true,"note":60,"velocity":0.76,"accent":false},{"active":true,"note":64,"velocity":0.82,"accent":false},{"active":true,"note":69,"velocity":0.88,"accent":false},{"active":true,"note":71,"velocity":0.94,"accent":true},{"active":true,"note":69,"velocity":0.75,"accent":false},{"active":true,"note":64,"velocity":0.72,"accent":false},{"active":true,"note":60,"velocity":0.68,"accent":false}]}'::jsonb,
  '{"filterCutoff":{"from":8400,"to":4200},"filterResonance":{"from":1.2,"to":3.2},"fmIndex":{"from":380,"to":195},"reverbMix":{"from":0.58,"to":0.36},"osc1Wave":{"from":"sine","to":"triangle"},"osc2Wave":{"from":"triangle","to":"sawtooth"},"osc2Semi":{"from":19,"to":12},"ampRelease":{"from":1.3,"to":0.34},"filterEnvAmount":{"from":2200,"to":3600},"ampDecay":{"from":0.72,"to":0.19},"ampSustain":{"from":0.06,"to":0.12},"fmRatio":{"from":4,"to":2.5},"reverbDecay":{"from":3.9,"to":2.6},"bpm":{"from":126,"to":134}}'::jsonb,
  '[-0.186045,-0.182385,-0.180584,0.257931,0.009422,-0.141874,-0.098787,-0.076739,-0.097761,-0.075493,-0.001319,-0.013696,0.252949,0.237606,0.407224,0.025377,0.220599,-0.334955,-0.212216,-0.123216,0.286854,0.1075,0.22829,-0.09375,-0.081812,-0.075813,0.121855,-0.031999,0.212026,-0.133147,-0.018383,-0.166132]'::extensions.vector(32),
  '{"warmth":27,"brightness":66,"punch":96,"shimmer":49,"grit":18,"space":43,"atlasX":0.528,"atlasY":-0.303}'::jsonb,
  0,
  0,
  0
) on conflict (id) do nothing;

insert into public.patches (
  id, slug, owner_id, author_name, title, description, category, tags,
  parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
  params, param_diff, acoustic_vec, timbre_axes, play_count, fork_count, star_count
) values (
  '22222222-2222-4222-8222-222222220004'::uuid,
  'frozen-ice-pad',
  'system:synthgrove',
  'Sam Patel',
  'Frozen Ice Pad',
  'Stretched the bell attack to 1.1s with breathy air noise, slow FM breathing, and maximum stereo chorus space.',
  'pad',
  array['ambient', 'ethereal', 'ice', 'shimmer', 'slow']::text[],
  '22222222-2222-4222-8222-222222220001'::uuid,
  '22222222-2222-4222-8222-222222220001'::uuid,
  extensions.text2ltree('glass_spire.frozen_ice_pad'),
  1,
  null,
  true,
  true,
  '{"osc1Wave":"triangle","osc1Detune":-4,"osc1Level":0.86,"osc2Wave":"sine","osc2Semi":12,"osc2Detune":14,"osc2Level":0.62,"subLevel":0,"fmIndex":145,"fmRatio":2,"noiseLevel":0.09,"filterType":"lowpass","filterCutoff":3400,"filterResonance":2.6,"filterEnvAmount":1600,"ampAttack":1.1,"ampDecay":1.8,"ampSustain":0.86,"ampRelease":3.1,"fltAttack":1.2,"fltDecay":1.9,"fltSustain":0.72,"lfoRate":0.25,"lfoDepth":0.42,"lfoTarget":"fm","drive":0.04,"chorusDepth":0.9,"delayTime":0.52,"delayFeedback":0.52,"delayMix":0.42,"reverbDecay":4.8,"reverbMix":0.72,"masterGain":0.74,"bpm":78,"swing":0,"steps":[{"active":true,"note":60,"velocity":0.85,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":67,"velocity":0.8,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":64,"velocity":0.85,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":71,"velocity":0.78,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false}]}'::jsonb,
  '{"filterCutoff":{"from":5600,"to":3400},"filterResonance":{"from":1.2,"to":2.6},"fmIndex":{"from":260,"to":145},"ampAttack":{"from":0.005,"to":1.1},"reverbMix":{"from":0.52,"to":0.72},"osc1Wave":{"from":"sine","to":"triangle"},"osc2Wave":{"from":"triangle","to":"sine"},"chorusDepth":{"from":0.45,"to":0.9},"delayMix":{"from":0.32,"to":0.42},"ampRelease":{"from":1.65,"to":3.1},"filterEnvAmount":{"from":2200,"to":1600},"ampDecay":{"from":1.15,"to":1.8},"ampSustain":{"from":0.18,"to":0.86},"lfoDepth":{"from":0.12,"to":0.42},"lfoRate":{"from":1.4,"to":0.25},"fmRatio":{"from":3.5,"to":2},"noiseLevel":{"from":0.03,"to":0.09},"reverbDecay":{"from":3.6,"to":4.8},"bpm":{"from":104,"to":78}}'::jsonb,
  '[-0.180264,-0.223736,-0.270337,0.219638,0.128986,-0.131381,-0.180238,-0.173225,-0.13497,-0.11674,-0.128562,-0.12322,0.121194,0.131085,0.031722,0.040154,-0.314755,-0.275883,0.050521,0.354228,0.165683,-0.061477,0.332448,-0.139702,-0.092769,-0.138618,0.044129,-0.052019,-0.20912,0.177248,0.112709,-0.129928]'::extensions.vector(32),
  '{"warmth":26,"brightness":55,"punch":29,"shimmer":56,"grit":12,"space":81,"atlasX":0.392,"atlasY":0.95}'::jsonb,
  0,
  1,
  0
) on conflict (id) do nothing;

insert into public.patches (
  id, slug, owner_id, author_name, title, description, category, tags,
  parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
  params, param_diff, acoustic_vec, timbre_axes, play_count, fork_count, star_count
) values (
  '22222222-2222-4222-8222-222222220005'::uuid,
  'celestial-choir',
  'system:synthgrove',
  'Rina Takahashi',
  'Celestial Choir',
  'Swapped carrier to sawtooth through a vocal-range bandpass formant filter with gentle pitch vibrato.',
  'pad',
  array['choir', 'vocal', 'formant', 'cinematic', 'space']::text[],
  '22222222-2222-4222-8222-222222220004'::uuid,
  '22222222-2222-4222-8222-222222220001'::uuid,
  extensions.text2ltree('glass_spire.frozen_ice_pad.celestial_choir'),
  2,
  null,
  true,
  true,
  '{"osc1Wave":"sawtooth","osc1Detune":-4,"osc1Level":0.86,"osc2Wave":"triangle","osc2Semi":12,"osc2Detune":14,"osc2Level":0.62,"subLevel":0,"fmIndex":75,"fmRatio":1.5,"noiseLevel":0.14,"filterType":"bandpass","filterCutoff":1900,"filterResonance":3.8,"filterEnvAmount":1100,"ampAttack":0.92,"ampDecay":1.8,"ampSustain":0.86,"ampRelease":2.8,"fltAttack":1.2,"fltDecay":1.9,"fltSustain":0.72,"lfoRate":4.8,"lfoDepth":0.14,"lfoTarget":"pitch","drive":0.04,"chorusDepth":0.95,"delayTime":0.52,"delayFeedback":0.52,"delayMix":0.42,"reverbDecay":4.6,"reverbMix":0.7,"masterGain":0.74,"bpm":82,"swing":0,"steps":[{"active":true,"note":64,"velocity":0.88,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":69,"velocity":0.84,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":71,"velocity":0.9,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":67,"velocity":0.82,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false}]}'::jsonb,
  '{"filterType":{"from":"lowpass","to":"bandpass"},"filterCutoff":{"from":3400,"to":1900},"filterResonance":{"from":2.6,"to":3.8},"fmIndex":{"from":145,"to":75},"ampAttack":{"from":1.1,"to":0.92},"osc1Wave":{"from":"triangle","to":"sawtooth"},"osc2Wave":{"from":"sine","to":"triangle"},"chorusDepth":{"from":0.9,"to":0.95},"ampRelease":{"from":3.1,"to":2.8},"filterEnvAmount":{"from":1600,"to":1100},"lfoDepth":{"from":0.42,"to":0.14},"lfoRate":{"from":0.25,"to":4.8},"lfoTarget":{"from":"fm","to":"pitch"},"fmRatio":{"from":2,"to":1.5},"noiseLevel":{"from":0.09,"to":0.14},"reverbDecay":{"from":4.8,"to":4.6},"bpm":{"from":78,"to":82}}'::jsonb,
  '[-0.148868,-0.139391,-0.22567,0.079087,0.195873,0.058567,0.155682,0.30796,0.30796,0.08625,-0.013547,-0.009031,0.165329,0.106689,0.174535,0.022959,-0.241987,-0.221351,0.069458,0.290362,0.30236,0.302979,0.275165,-0.130508,0.195764,0.095676,-0.032262,-0.002031,-0.15364,0.123184,0.026946,-0.086155]'::extensions.vector(32),
  '{"warmth":27,"brightness":61,"punch":39,"shimmer":58,"grit":19,"space":79,"atlasX":0.46,"atlasY":0.907}'::jsonb,
  0,
  0,
  0
) on conflict (id) do nothing;

insert into public.patches (
  id, slug, owner_id, author_name, title, description, category, tags,
  parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
  params, param_diff, acoustic_vec, timbre_axes, play_count, fork_count, star_count
) values (
  '33333333-3333-4333-8333-333333330001'::uuid,
  'tape-ghost',
  'system:synthgrove',
  'Sam Patel',
  'Tape Ghost',
  'Nostalgic VHS keys with gentle pitch flutter, tape hiss, and warm saturation — great classroom example of LFO modulation.',
  'keys',
  array['lofi', 'vhs', 'tape', 'wobble', 'warm']::text[],
  null,
  '33333333-3333-4333-8333-333333330001'::uuid,
  extensions.text2ltree('tape_ghost'),
  0,
  null,
  true,
  true,
  '{"osc1Wave":"triangle","osc1Detune":-9,"osc1Level":0.82,"osc2Wave":"sine","osc2Semi":12,"osc2Detune":11,"osc2Level":0.34,"subLevel":0.18,"fmIndex":42,"fmRatio":2,"noiseLevel":0.14,"filterType":"lowpass","filterCutoff":1750,"filterResonance":1.3,"filterEnvAmount":1300,"ampAttack":0.018,"ampDecay":0.78,"ampSustain":0.34,"ampRelease":0.85,"fltAttack":0.014,"fltDecay":0.54,"fltSustain":0.22,"lfoRate":1.9,"lfoDepth":0.24,"lfoTarget":"pitch","drive":0.38,"chorusDepth":0.62,"delayTime":0.41,"delayFeedback":0.36,"delayMix":0.26,"reverbDecay":2.4,"reverbMix":0.38,"masterGain":0.74,"bpm":92,"swing":0.24,"steps":[{"active":true,"note":60,"velocity":0.88,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":64,"velocity":0.72,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":67,"velocity":0.84,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":71,"velocity":0.76,"accent":false},{"active":true,"note":62,"velocity":0.86,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":65,"velocity":0.74,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":69,"velocity":0.82,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":67,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false}]}'::jsonb,
  '{}'::jsonb,
  '[-0.219507,0.060683,-0.284425,0.292137,0.00955,-0.249295,-0.136795,-0.194378,-0.180287,-0.194079,-0.176926,-0.163159,0.122046,0.104345,0.048728,0.008923,0.249854,-0.15953,0.113294,0.187236,0.04164,-0.127664,0.456875,-0.053916,-0.150574,-0.195422,-0.104701,-0.140577,0.20108,-0.09432,-0.016657,-0.013801]'::extensions.vector(32),
  '{"warmth":43,"brightness":45,"punch":73,"shimmer":33,"grit":27,"space":50,"atlasX":0.027,"atlasY":-0.036}'::jsonb,
  0,
  3,
  0
) on conflict (id) do nothing;

insert into public.patches (
  id, slug, owner_id, author_name, title, description, category, tags,
  parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
  params, param_diff, acoustic_vec, timbre_axes, play_count, fork_count, star_count
) values (
  '33333333-3333-4333-8333-333333330002'::uuid,
  'dusty-rhodes-drift',
  'system:synthgrove',
  'Jules Baptiste',
  'Dusty Rhodes Drift',
  'Added 1:1 FM tine bark to the Tape Ghost core with lush stereo chorus for late-night beatmaking.',
  'keys',
  array['rhodes', 'electric-piano', 'lofi', 'soul', 'chill']::text[],
  '33333333-3333-4333-8333-333333330001'::uuid,
  '33333333-3333-4333-8333-333333330001'::uuid,
  extensions.text2ltree('tape_ghost.dusty_rhodes_drift'),
  1,
  null,
  true,
  true,
  '{"osc1Wave":"sine","osc1Detune":-9,"osc1Level":0.82,"osc2Wave":"triangle","osc2Semi":0,"osc2Detune":11,"osc2Level":0.48,"subLevel":0.18,"fmIndex":115,"fmRatio":1,"noiseLevel":0.08,"filterType":"lowpass","filterCutoff":2350,"filterResonance":1.3,"filterEnvAmount":1300,"ampAttack":0.008,"ampDecay":0.95,"ampSustain":0.24,"ampRelease":0.92,"fltAttack":0.014,"fltDecay":0.54,"fltSustain":0.22,"lfoRate":3.1,"lfoDepth":0.18,"lfoTarget":"pitch","drive":0.26,"chorusDepth":0.76,"delayTime":0.41,"delayFeedback":0.36,"delayMix":0.26,"reverbDecay":2.1,"reverbMix":0.32,"masterGain":0.74,"bpm":88,"swing":0.28,"steps":[{"active":true,"note":57,"velocity":0.88,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":64,"velocity":0.74,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":60,"velocity":0.82,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":67,"velocity":0.78,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":55,"velocity":0.86,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":62,"velocity":0.72,"accent":false},{"active":true,"note":64,"velocity":0.7,"accent":false},{"active":true,"note":67,"velocity":0.84,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":69,"velocity":0.76,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false}]}'::jsonb,
  '{"filterCutoff":{"from":1750,"to":2350},"fmIndex":{"from":42,"to":115},"reverbMix":{"from":0.38,"to":0.32},"drive":{"from":0.38,"to":0.26},"osc1Wave":{"from":"triangle","to":"sine"},"osc2Wave":{"from":"sine","to":"triangle"},"osc2Semi":{"from":12,"to":0},"chorusDepth":{"from":0.62,"to":0.76},"ampRelease":{"from":0.85,"to":0.92},"ampDecay":{"from":0.78,"to":0.95},"ampSustain":{"from":0.34,"to":0.24},"lfoDepth":{"from":0.24,"to":0.18},"lfoRate":{"from":1.9,"to":3.1},"fmRatio":{"from":2,"to":1},"noiseLevel":{"from":0.14,"to":0.08},"reverbDecay":{"from":2.4,"to":2.1},"bpm":{"from":92,"to":88}}'::jsonb,
  '[-0.233239,-0.067308,-0.312077,0.279001,-0.152155,-0.199536,-0.192709,-0.223846,-0.202475,-0.197872,-0.173381,-0.157629,0.072494,0.044023,-0.029881,-0.107343,0.238619,-0.14681,0.155678,0.173856,-0.026156,-0.150035,0.358286,-0.106214,-0.203403,-0.200241,0.010605,-0.134256,0.217781,-0.101924,-0.011931,-0.087153]'::extensions.vector(32),
  '{"warmth":39,"brightness":47,"punch":74,"shimmer":44,"grit":18,"space":44,"atlasX":0.108,"atlasY":-0.055}'::jsonb,
  0,
  0,
  0
) on conflict (id) do nothing;

insert into public.patches (
  id, slug, owner_id, author_name, title, description, category, tags,
  parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
  params, param_diff, acoustic_vec, timbre_axes, play_count, fork_count, star_count
) values (
  '33333333-3333-4333-8333-333333330003'::uuid,
  'warm-tape-brass',
  'system:synthgrove',
  'Devon Ortiz',
  'Warm Tape Brass',
  'Slow 140ms filter brass swell on detuned sawtooth oscillators with subtle tape drive and vibrato.',
  'lead',
  array['brass', 'boards', 'vintage', 'analog', 'cinematic']::text[],
  '33333333-3333-4333-8333-333333330001'::uuid,
  '33333333-3333-4333-8333-333333330001'::uuid,
  extensions.text2ltree('tape_ghost.warm_tape_brass'),
  1,
  null,
  true,
  true,
  '{"osc1Wave":"sawtooth","osc1Detune":-9,"osc1Level":0.82,"osc2Wave":"sawtooth","osc2Semi":0,"osc2Detune":14,"osc2Level":0.72,"subLevel":0.28,"fmIndex":18,"fmRatio":2,"noiseLevel":0.05,"filterType":"lowpass","filterCutoff":980,"filterResonance":1.9,"filterEnvAmount":3100,"ampAttack":0.11,"ampDecay":0.55,"ampSustain":0.74,"ampRelease":0.62,"fltAttack":0.14,"fltDecay":0.68,"fltSustain":0.45,"lfoRate":4.2,"lfoDepth":0.14,"lfoTarget":"pitch","drive":0.46,"chorusDepth":0.54,"delayTime":0.41,"delayFeedback":0.36,"delayMix":0.26,"reverbDecay":2.2,"reverbMix":0.34,"masterGain":0.74,"bpm":98,"swing":0.12,"steps":[{"active":true,"note":53,"velocity":0.92,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":57,"velocity":0.88,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":60,"velocity":0.86,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":62,"velocity":0.94,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":60,"velocity":0.76,"accent":false},{"active":true,"note":57,"velocity":0.84,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":55,"velocity":0.8,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false}]}'::jsonb,
  '{"filterCutoff":{"from":1750,"to":980},"filterResonance":{"from":1.3,"to":1.9},"fmIndex":{"from":42,"to":18},"ampAttack":{"from":0.018,"to":0.11},"reverbMix":{"from":0.38,"to":0.34},"drive":{"from":0.38,"to":0.46},"osc1Wave":{"from":"triangle","to":"sawtooth"},"osc2Wave":{"from":"sine","to":"sawtooth"},"osc2Semi":{"from":12,"to":0},"chorusDepth":{"from":0.62,"to":0.54},"ampRelease":{"from":0.85,"to":0.62},"subLevel":{"from":0.18,"to":0.28},"filterEnvAmount":{"from":1300,"to":3100},"ampDecay":{"from":0.78,"to":0.55},"ampSustain":{"from":0.34,"to":0.74},"lfoDepth":{"from":0.24,"to":0.14},"lfoRate":{"from":1.9,"to":4.2},"noiseLevel":{"from":0.14,"to":0.05},"reverbDecay":{"from":2.4,"to":2.2},"bpm":{"from":92,"to":98}}'::jsonb,
  '[-0.186658,0.182523,-0.239751,0.257973,-0.067154,-0.108981,-0.057834,-0.018738,-0.002869,-0.031945,-0.056382,-0.02567,0.250799,0.219478,0.441269,-0.102289,0.163557,-0.08815,0.207243,0.416054,-0.020119,0.02954,0.403446,-0.004732,-0.068051,-0.049402,-0.126077,-0.095043,0.049522,-0.114572,-0.06619,-0.00331]'::extensions.vector(32),
  '{"warmth":49,"brightness":50,"punch":50,"shimmer":30,"grit":38,"space":45,"atlasX":0.014,"atlasY":0.16}'::jsonb,
  0,
  0,
  0
) on conflict (id) do nothing;

insert into public.patches (
  id, slug, owner_id, author_name, title, description, category, tags,
  parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
  params, param_diff, acoustic_vec, timbre_axes, play_count, fork_count, star_count
) values (
  '33333333-3333-4333-8333-333333330004'::uuid,
  'orbital-telemetry-drone',
  'system:synthgrove',
  'Maya Chen',
  'Orbital Telemetry Drone',
  'Irrational 1.414 FM ratio with slow sweeping resonant bandpass and sub-octave roar for deep-space game ambience.',
  'fx',
  array['drone', 'scifi', 'space', 'dark', 'texture']::text[],
  '33333333-3333-4333-8333-333333330001'::uuid,
  '33333333-3333-4333-8333-333333330001'::uuid,
  extensions.text2ltree('tape_ghost.orbital_telemetry_drone'),
  1,
  null,
  true,
  true,
  '{"osc1Wave":"sawtooth","osc1Detune":-9,"osc1Level":0.82,"osc2Wave":"square","osc2Semi":-12,"osc2Detune":22,"osc2Level":0.55,"subLevel":0.58,"fmIndex":210,"fmRatio":1.414,"noiseLevel":0.24,"filterType":"bandpass","filterCutoff":820,"filterResonance":7.2,"filterEnvAmount":1900,"ampAttack":1.25,"ampDecay":1.5,"ampSustain":0.9,"ampRelease":3.4,"fltAttack":0.014,"fltDecay":0.54,"fltSustain":0.22,"lfoRate":0.45,"lfoDepth":0.72,"lfoTarget":"cutoff","drive":0.52,"chorusDepth":0.68,"delayTime":0.58,"delayFeedback":0.62,"delayMix":0.48,"reverbDecay":4.5,"reverbMix":0.68,"masterGain":0.74,"bpm":72,"swing":0,"steps":[{"active":true,"note":45,"velocity":0.9,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":47,"velocity":0.85,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false}]}'::jsonb,
  '{"filterType":{"from":"lowpass","to":"bandpass"},"filterCutoff":{"from":1750,"to":820},"filterResonance":{"from":1.3,"to":7.2},"fmIndex":{"from":42,"to":210},"ampAttack":{"from":0.018,"to":1.25},"reverbMix":{"from":0.38,"to":0.68},"drive":{"from":0.38,"to":0.52},"osc1Wave":{"from":"triangle","to":"sawtooth"},"osc2Wave":{"from":"sine","to":"square"},"osc2Semi":{"from":12,"to":-12},"chorusDepth":{"from":0.62,"to":0.68},"delayMix":{"from":0.26,"to":0.48},"ampRelease":{"from":0.85,"to":3.4},"subLevel":{"from":0.18,"to":0.58},"filterEnvAmount":{"from":1300,"to":1900},"ampDecay":{"from":0.78,"to":1.5},"ampSustain":{"from":0.34,"to":0.9},"lfoDepth":{"from":0.24,"to":0.72},"lfoRate":{"from":1.9,"to":0.45},"lfoTarget":{"from":"pitch","to":"cutoff"},"fmRatio":{"from":2,"to":1.414},"noiseLevel":{"from":0.14,"to":0.24},"reverbDecay":{"from":2.4,"to":4.5},"bpm":{"from":92,"to":72}}'::jsonb,
  '[-0.079883,-0.023752,-0.136423,-0.052946,-0.069944,0.069688,0.143636,0.327565,0.29498,0.065868,0.03732,0.052833,0.183568,0.125796,0.312856,0.01402,-0.242708,-0.200359,0.080661,0.308847,0.181911,0.327565,0.294661,-0.088152,0.128913,0.104982,0.106069,0.120227,-0.195948,0.16542,0.158323,0.103573]'::extensions.vector(32),
  '{"warmth":53,"brightness":61,"punch":29,"shimmer":66,"grit":51,"space":82,"atlasX":0.108,"atlasY":0.95}'::jsonb,
  0,
  1,
  0
) on conflict (id) do nothing;

insert into public.patches (
  id, slug, owner_id, author_name, title, description, category, tags,
  parent_id, root_id, lineage, generation, studio_id, is_public, is_system,
  params, param_diff, acoustic_vec, timbre_axes, play_count, fork_count, star_count
) values (
  '33333333-3333-4333-8333-333333330005'::uuid,
  'glitch-perc-zap',
  'system:synthgrove',
  'Kira Lindholm',
  'Glitch Perc Zap',
  'Collapsed the Orbital Drone into a 90ms high-FM percussive zap with fast 14.5Hz FM wobble and heavy distortion.',
  'fx',
  array['glitch', 'percussion', 'laser', 'sfx', 'grit']::text[],
  '33333333-3333-4333-8333-333333330004'::uuid,
  '33333333-3333-4333-8333-333333330001'::uuid,
  extensions.text2ltree('tape_ghost.orbital_telemetry_drone.glitch_perc_zap'),
  2,
  null,
  true,
  true,
  '{"osc1Wave":"square","osc1Detune":-9,"osc1Level":0.82,"osc2Wave":"sawtooth","osc2Semi":19,"osc2Detune":22,"osc2Level":0.55,"subLevel":0.08,"fmIndex":520,"fmRatio":5.7,"noiseLevel":0.34,"filterType":"highpass","filterCutoff":1150,"filterResonance":9.8,"filterEnvAmount":5400,"ampAttack":0.004,"ampDecay":0.09,"ampSustain":0,"ampRelease":0.11,"fltAttack":0.004,"fltDecay":0.075,"fltSustain":0,"lfoRate":14.5,"lfoDepth":0.64,"lfoTarget":"fm","drive":0.82,"chorusDepth":0.15,"delayTime":0.14,"delayFeedback":0.54,"delayMix":0.36,"reverbDecay":0.9,"reverbMix":0.16,"masterGain":0.74,"bpm":138,"swing":0.1,"steps":[{"active":true,"note":60,"velocity":0.95,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":72,"velocity":0.78,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":67,"velocity":0.86,"accent":false},{"active":true,"note":64,"velocity":0.65,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":76,"velocity":0.92,"accent":true},{"active":true,"note":60,"velocity":0.9,"accent":true},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":71,"velocity":0.8,"accent":false},{"active":true,"note":67,"velocity":0.84,"accent":false},{"active":false,"note":60,"velocity":0.7,"accent":false},{"active":true,"note":79,"velocity":0.96,"accent":true},{"active":true,"note":62,"velocity":0.72,"accent":false}]}'::jsonb,
  '{"filterType":{"from":"bandpass","to":"highpass"},"filterCutoff":{"from":820,"to":1150},"filterResonance":{"from":7.2,"to":9.8},"fmIndex":{"from":210,"to":520},"ampAttack":{"from":1.25,"to":0.004},"reverbMix":{"from":0.68,"to":0.16},"drive":{"from":0.52,"to":0.82},"osc1Wave":{"from":"sawtooth","to":"square"},"osc2Wave":{"from":"square","to":"sawtooth"},"osc2Semi":{"from":-12,"to":19},"chorusDepth":{"from":0.68,"to":0.15},"delayMix":{"from":0.48,"to":0.36},"ampRelease":{"from":3.4,"to":0.11},"subLevel":{"from":0.58,"to":0.08},"filterEnvAmount":{"from":1900,"to":5400},"ampDecay":{"from":1.5,"to":0.09},"ampSustain":{"from":0.9,"to":0},"lfoDepth":{"from":0.72,"to":0.64},"lfoRate":{"from":0.45,"to":14.5},"lfoTarget":{"from":"cutoff","to":"fm"},"fmRatio":{"from":1.414,"to":5.7},"noiseLevel":{"from":0.24,"to":0.34},"reverbDecay":{"from":4.5,"to":0.9},"bpm":{"from":72,"to":138}}'::jsonb,
  '[-0.04916,-0.066228,-0.081862,-0.092203,-0.118705,-0.022778,0.236867,0.221863,0.242602,0.226948,0.265454,0.261225,0.180729,0.14556,0.265454,0.197657,0.132727,-0.234877,-0.168379,-0.112992,0.116492,0.265454,0.101004,-0.085903,0.081299,0.227867,0.265454,0.173274,0.127569,-0.126233,0.038712,0.193276]'::extensions.vector(32),
  '{"warmth":33,"brightness":80,"punch":95,"shimmer":72,"grit":78,"space":29,"atlasX":0.636,"atlasY":-0.323}'::jsonb,
  0,
  0,
  0
) on conflict (id) do nothing;
