# 04 — Digital self-control tools and distraction (HCI research)

Grades: A = robust (meta-analyses or replicated), B = decent but limited, C = single study, mixed or contested,
D = popular claim with weak or failed evidence. "Unverified" marks anything I could not confirm at the source.

## 1. Summary

- **Blocking works while it is on, and stops working when it is off.** Digital self-control tools (DSCTs)
  have a small-to-medium effect on time spent on distractions. The authors of the main meta-analysis
  conclude that the tools do not build new habits, so the effect does not last once the tool is gone
  (Monge Roffarello & De Russis 2023; B). Effects end or reverse when an intervention stops (Okeke 2018;
  Haliburton 2024).
- **The main way tools fail is drift, not uninstalling.** In the logs of more than 8,000 HabitLab users,
  people chose hard interventions at first and slowly moved to easier ones. Over half ended up with the
  tool installed but no interventions active, while still expecting to "re-strengthen" soon (Kovacs et al.
  2021; B). Rotating interventions was more effective but nearly doubled attrition. A just-in-time
  explanation halved that attrition (Kovacs et al. 2018; B).
- **Delay and friction are the most under-used mechanism.** Only 2 of 367 reviewed tools used delay
  directly (Lyngs et al. 2019). The best field evidence for it is the "one sec" app: a short delay plus the
  option to give up reduced openings of target apps by 57% over 6 weeks. The dismiss option mattered most
  and a text deliberation prompt did nothing (Grüning et al. 2023; B, but the app's founder is a co-author).
- **Blocking raises perceived focus most for the people most prone to distraction.** It has a cost for
  people who control their own work: more workload, longer stretches without breaks, more stress (Mark,
  Czerwinski & Iqbal 2018; C, n = 32).
- **Notifications matter more than whether the phone is in view.** The "brain drain" effect of a phone
  merely being present (Ward et al. 2017) failed a preregistered direct replication. Two of three
  meta-analyses find it null or limited to working memory (D as usually stated). Notifications are
  different: alerts on vs off changed inattention in a within-subjects experiment (Kushlev et al. 2016),
  and batching them three times a day improved wellbeing while turning them off entirely raised FOMO
  (Fitz et al. 2019; B).
- **Email:** checking 3 times a day lowered stress (Kushlev & Dunn 2015; C). An email cut-off led to fewer
  window switches and lower stress (Mark et al. 2012; C, n = 13). Batching email was linked to higher
  self-rated productivity but _not_ lower stress (Mark et al. 2016; C).
- **Social presence is double-edged for deep work.** Classic meta-analytic evidence says the presence of
  others speeds up simple tasks but slightly impairs complex ones (Bond & Titus 1983; A for the general
  pattern). Body doubling and Focusmate have **no controlled peer-reviewed evaluation**: only surveys, one
  12-person VR preprint, and company figures (C/D). Group-based limiting beat individual limiting in small
  field studies (Ko et al. 2015; C).
- **Signalling focus to others works.** FlowLight, a desk light driven by computer activity, reduced
  in-person interruptions by 46%, and 86% of 449 workers kept using it after the study (Züger et al. 2017;
  B/C, the 46% comes from 36 interruption logs).
- **Self-reports of media use are only moderately accurate** (Parry et al. 2021, preregistered
  meta-analysis of 106 effect sizes; A). People rarely engage with passive trackers like RescueTime
  (Collins et al. 2014; C). Negative framing ("time on distractions") improved productivity but raised
  stress (Kim et al. 2016; C, n = 24).
- **ADHD:** tools for adults with ADHD are under-researched and mostly framed around deficits (Spiel et al.
  2022). There is no solid trial evidence for timers, "externalised time" or body doubling. Popular advice
  here runs well ahead of the data (D/C).

## 2. Findings by theme

### 2.1 What DSCTs do, and how they fail

**Lyngs et al. 2019 (CHI), "Self-Control in Cyberspace"** reviewed 367 apps and extensions from the Chrome,
Play and Apple stores and mapped them onto a dual-systems model of self-regulation. They grouped features
into clusters:

| Cluster                                       | Share of tools |
| --------------------------------------------- | -------------- |
| Block or remove distractions                  | 74%            |
| Self-tracking                                 | 38%            |
| Goal advancement                              | 35%            |
| Reward or punishment                          | 22%            |
| Friction for removing the block (a 2nd layer) | 14% (50 tools) |

The second layer took several forms: a session that cannot be stopped, a password or effortful task to
override, admin rights against uninstalling, or a delay before override.

Underexplored mechanisms:

- **Habit scaffolding** (18%): implementation intentions, and blocking tied to a location.
- **Delay** (4% without counting plain timers; 2 tools used it directly).
- **Expectancy / self-efficacy.** The authors highlight _Wormhole Escaper_, which lets users encourage
  themselves when they resist an urge. This is the closest analogue in the literature to Bollingen's "urge
  resisted" tally.

They also raise the ethical question of "how far a tool should go to hold users accountable for their past
preferences." This is a review of features, not of outcomes. Grade: B as a map of the market, not evidence
of what works.

**Monge Roffarello & De Russis 2023 (TOCHI), systematic review and meta-analysis.** They find a
small-to-medium effect on time spent on distracting sources, but the tools are "not effective in the long
term, as they do not promote the formation of new habits." I could not read the full text, so the study
count and the exact effect size are unverified. Their earlier CHI 2019 field study ("Race towards digital
wellbeing", n = 38, 3 weeks) argued the same: tools should support habit formation, not just restriction.
Grade: B.

**Lyngs et al. 2020 (CHI), Facebook interventions.** n = 58 students, 6 weeks, randomised to goal reminders,
a removed newsfeed, or a control. Both interventions helped people stay on task. Goal reminders were often
found irritating, and removing the newsfeed caused fear of missing information. The authors recommend
flexible blocking matched to each user's own definition of distraction. Grade: C.

**Failure modes, from the logs:**

- **Drift to easier settings.** HabitLab, more than 8,000 users (Kovacs, Wu & Bernstein 2021, CHI). Users
  start strict and weaken over time. Over half keep the tool with no interventions on. They repeatedly ask
  to be asked again later instead of saving an easier setting. Grade: B (large logs, one platform).
- **Novelty vs retention.** HabitLab rotating interventions (Kovacs et al. 2018, CSCW). Rotation cut time
  on target sites by more, but nearly doubled uninstalls (survival after a week: 74% static vs 52%
  rotating, per the authors' slides). Explaining the rotation just in time halved the attrition. Lack of a
  sense of control is the proposed mechanism. Grade: B.
- **Breaks and rebound.** one sec log study (Haliburton et al. 2024, CHI, n = 1,039 real users). Friction
  lowered how often people tried to open apps over time. But users take breaks from the tool and quickly
  return to overuse when they do. Grade: B/C (organic logs, no control group).
- **Effects stop when the intervention stops.** Okeke et al. 2018 (MobileHCI, n = 50): escalating
  vibration past a Facebook limit cut time by more than 20% but did not reduce the number of opens. Use
  returned to baseline after the intervention ended. Grade: C.

**Demand for commitment is real.** Allcott, Gentzkow & Song 2022 (AER, randomised experiment): offering
people limits on their _future_ screen time substantially reduced use, and take-up showed real demand for a
commitment device. Grade: B+ (large preregistered RCT, but about phone social media). This is the economics
counterpart to Bollingen's "decide before, then be held to it" design.

**Group limiting.** NUGU (Ko et al. 2015, CSCW): group-based limiting reduced use and individual limiting
did not (small sample). Lock n' LoL (Ko et al. 2016, CHI) deployed group locking to 976 people on a campus,
and perceived distraction fell. Grade: C.

### 2.2 Hard block vs friction vs delay

**Grüning, Riedel & Lorenz-Spreen 2023 (PNAS).** A 6-week field experiment with n = 280 testing a delay
pop-up before a chosen app opens. Openings of target apps fell 57%. The _option to dismiss_ the attempt had
the strongest effect, the time delay also helped, and the deliberation message was not effective.
Participants reported more satisfaction with their use. Caveat: Riedel founded one sec. Grade: B (one
well-designed field experiment, a conflict of interest, and a log study that agrees).

**Mark, Czerwinski & Iqbal 2018 (CHI).** Field study, n = 32 information workers, software blocking online
distractions.

- Self-rated focus and productivity were significantly higher when blocked.
- The people most prone to social-media distraction gained the most.
- People with high control over their work reported _higher workload_. They also took longer stretches
  without physical breaks and were more stressed as a result.

The study did not block phones. Grade: C.

**Synthesis.** Hard blocks reliably stop the behaviour while they are on. Friction with an easy, explicit
"I'll stop" is what moved behaviour in the best field trial, and it is less likely to provoke the
reactance and drift seen in HabitLab. Strictness that users cannot undo (lock-in) has no outcome evidence
for or against it. The literature treats it as an ethical design question (Lyngs 2019). SwitchTube
(Lukoff et al. 2023, CHI) points the same way: "adaptable commitment interfaces," where the user switches
between a focus mode and an explore mode, support the user's sense of agency. Grade: C.

### 2.3 Phones and notifications

- **Ward et al. 2017** (J. Assoc. Consumer Research), "Brain drain": working memory and fluid intelligence
  were lower when the phone was on the desk than in another room.
- A **preregistered direct replication of Experiment 2** (Acta Psychologica 2022, PMID 36007374) found
  _no_ difference between locations. The authors are commonly cited as Ruiz Pardo & Minda; I could not
  confirm the names from the record.
- **Hartmann et al. 2020** (Consciousness and Cognition) found no overall effect on short-term or
  prospective memory. Prospective memory was worse only for highly phone-dependent people.
- The meta-analyses disagree:
  - Böttger et al. 2023 (Behavioral Sciences, 22 studies, 43 effects): g = −0.14, significant only for
    memory and only in Asian samples, I² = 62%.
  - Parry 2024 (Media Psychology, k = 56, N = 7,093): a negative effect on working memory only, with null
    results for other functions. Parry calls the effect "smaller than theorized" and the literature
    methodologically weak.
  - Hartanto et al. 2024 (Technology, Mind, and Behavior, 33 studies, N = 4,368): d = −0.02, not
    significant, and not moderated by phone dependence.
- **Grade: D** for "a phone in sight drains your brain". The best estimate is zero to small.

**Notifications and use are a different story:**

- **Kushlev, Proulx & Dunn 2016 (CHI).** n = 221 students, within-subjects, order set by coin flip: a week
  with alerts on and the phone in reach vs a week with alerts off and the phone away. Inattention and
  hyperactivity symptoms were higher with alerts on. Higher inattention predicted lower productivity and
  wellbeing. Grade: B/C. Note that the manipulation bundles notifications with how close the phone was.
- **Fitz et al. 2019 (Computers in Human Behavior).** Randomised field experiment, n = 237, notifications
  as usual vs batched vs never. Three batches a day gave better attention, productivity, wellbeing and a
  sense of control. _Never_ receiving notifications raised FOMO and anxiety. Grade: B.
- **Pielot & Rello 2017 (MobileHCI), Do Not Disturb challenge.** n = 30, 24 hours without notifications.
  Participants were less distracted and more productive, but anxious about responsiveness and less
  connected. The paper reports that all of them turned notifications back on afterwards. The researchers
  could not recruit anyone for a full week. Grade: C.

### 2.4 Email and chat checking

- **Kushlev & Dunn 2015 (Computers in Human Behavior).** n = 124 adults, crossover design: limiting email
  checks to 3 a day lowered daily stress, which predicted wellbeing. Adherence was imperfect: the "limited"
  group checked about 4.5–5 times a day, from a baseline of about 15, per secondary sources. Grade: C.
- **Mark, Voida & Cardello 2012 (CHI).** Email cut off for 5 days, n = 13. Window switching roughly halved
  (37 to 18 per hour, per the press release), people stayed on tasks longer, and heart-rate variability
  indicated lower stress. People felt somewhat isolated. Grade: C.
- **Mark et al. 2016 (CHI).** About 40 workers. More daily time on email went with lower productivity and
  higher measured stress. Batching went with higher self-rated productivity, but there was "no evidence
  that batching email leads to lower stress." People who chose when to check email (self-interruption)
  rated their productivity higher than those reacting to notifications. Grade: C.

### 2.5 Social facilitation, accountability, body doubling

- **Classic social facilitation.** Triplett (1898) and Zajonc (1965) are foundational. In a meta-analysis
  of 241 studies, others' presence slightly speeds up simple tasks and _impairs accuracy on complex ones_
  (Bond & Titus 1983, Psychological Bulletin). Grade: A for the general pattern. Deep work is by
  definition complex, so an observing audience is not obviously helpful.
- **Being with others vs being evaluated.** Co-working platforms change the social context to mutual,
  non-evaluative presence plus a public commitment, which is a different thing from an audience. Lee et
  al. 2021 (CHI) analysed 30 "study with me" videos and interviewed 12 viewers. Viewers used them for
  ambience, "controllable peer pressure" and emotional support. Qualitative; grade C.
- **Body doubling.** Eagle & Ringland 2024 (ACM TACCESS) surveyed about 220 people, mostly neurodivergent;
  about 75% reported using body doubling, and the authors give a two-dimensional model of space/time and
  mutuality. The sample details come from a secondary listing (unverified). Ara et al. 2025 (arXiv
  preprint, not peer-reviewed) had 12 adults with ADHD do a VR task faster with a human or AI body double
  than alone, and the authors themselves note no study has clearly shown body doubling is effective.
  Focusmate has **no peer-reviewed evaluation**. Its "143% productivity" is an internal survey. CHADD
  notes that the research has not been done. Grade: D for effectiveness claims, C for "people find it
  useful."
- **Accountability partner statistics.** Widely cited percentages, such as "95% success with an
  accountability appointment", are not peer-reviewed (D).

### 2.6 Ambient focus signals and calm technology

- **Weiser & Brown 1995/1996**, "Designing Calm Technology" (Xerox PARC), is a design philosophy, not
  evidence. Information should sit in the periphery and move to the centre only when needed. This matches
  Bollingen's tray, mini window and "only 3 notifications" stance.
- **Züger et al. 2017 (CHI), FlowLight.** n = 449 knowledge workers, 12 countries.
  - The light is set automatically from keyboard and mouse activity, plus manual control.
  - In-person interruptions fell 46%, based on 36 interruption logs.
  - Important interruptions were mostly not affected.
  - 86% were still using it after the 2-month study.
  - Grade: B/C. The sample is large for use and retention but small for the 46% figure.
  - The mechanism is social: colleagues see the state and choose to defer.

### 2.7 Passive vs manual tracking

- **Parry et al. 2021 (Nature Human Behaviour).** Preregistered meta-analysis, 106 effect sizes:
  self-reported media use correlates only moderately with logged use, rarely matches it, and "problematic
  use" scales correlate even more weakly. Grade: A. Bollingen's minutes, focus ratings and distraction
  notes are self-report and will contain this error, even though session start and end times are logged
  automatically.
- **Collins et al. 2014 (OzCHI).** Students simply did not engage with RescueTime. Barriers included data
  that lacked salience, context, credibility and actionable advice. Grade: C.
- **Meyer et al. 2017 (PACM HCI / CSCW).** n = 43 developers over 3 weeks, plus a survey of 413. They
  recommend pairing passive logs with brief experience-sampling self-reports to give richer insight.
  Their open-source PersonalAnalytics deliberately lets users self-report productivity instead of
  inferring it. Grade: C.
- **Kim et al. 2016 (CHI), TimeAware.** n = 24 over 8 weeks, built on RescueTime data. Only the
  negatively framed display (time on distractions) improved productivity, and it also raised stress.
  Grade: C.

### 2.8 Urges

- **Urge surfing** is observing a craving without acting on it until it passes. It comes from relapse
  prevention (Marlatt & Gordon 1985). In a small RCT with college smokers, a brief urge-surfing
  instruction reduced cigarettes over 7 days vs controls (Bowen & Marlatt 2009; C).
- A later study noted that the _mechanism_, whether it works by helping people surf urges, remains
  untested.
- Counting urges is a form of self-monitoring, which on its own can change behaviour (reactivity). No
  digital-distraction study tests an urge tally directly. The nearest design is Wormhole Escaper in
  Lyngs 2019, which is unevaluated.

### 2.9 ADHD and neurodivergent users

- **Spiel et al. 2022 (CHI)**, a critical review by neurodivergent authors: ADHD technology research is
  dominated by neuro-normative and deficit framing, focuses on children, and rarely involves people with
  ADHD as partners.
- **A 2025/26 scoping review of adult ADHD assistive tech** (Tan et al., workshop preprint, 46 papers)
  found mostly psychoeducation and cognitive training, few evaluated assistive tools, and no separate
  category for timers or body doubling. Evidence is mostly descriptive.
- Kushlev et al. 2016 shows notifications _raise ADHD-like symptoms in non-clinical students_. That fits
  removing interruptions, but it says nothing about treatment.
- "Externalise time" (visible timers, Barkley's model) is clinically common advice. I found no HCI trial
  of it for adults. Grade: D/C.

## 3. Implications for Bollingen

### (a) What the app already does that the evidence supports

- **Blocking scoped to a session the user chose in advance.** This is a commitment device of the kind
  Allcott et al. show people want and benefit from (B). It suits the people Mark 2018 found gain most.
- **A stable, predictable intervention.** One blocking behaviour, no rotation, no surprises. This avoids
  the attrition cost of rotating interventions (Kovacs 2018; B).
- **Internet windows.** These match notification and email _batching_ (Fitz 2019, B; Kushlev & Dunn 2015,
  C). Batching beats both "always on" and "never", which suits windows over total abstinence.
- **Start form with intention, location and rules.** This targets habit scaffolding and implementation
  intentions, the gap Lyngs 2019 identified (theory B, outcomes untested). The location rule is
  essentially the "blocking tied to location" idea from that paper.
- **Only 3 notifications, tray and mini window.** This is calm technology in practice, and it does not add
  notifications of its own to the interruption load.
- **The "urge resisted" tally.** It targets the under-used expectancy / self-efficacy component (Lyngs 2019) and is framed positively. TimeAware suggests negative framing would raise productivity at the
  price of stress, and Bollingen's quiet positioning rightly chooses the calmer frame.

### (b) Where the evidence says it is wrong or at risk

1. **Drift and quiet disabling.** Users of strict tools weaken them over time while expecting to tighten
   them again (Kovacs 2021; B). The risk is that Bollingen users trim the blocklist, shorten internet-free
   time, or stop starting sessions, and the notebook does not show it.
2. **Self-report bias** (Parry 2021; A). Minutes and focus ratings are self-reported. The scoreboard
   streak and weekly-hours target reward reporting, not necessarily working. Session start and end are
   logged, which helps, but "minutes that count" and focus quality are not.
3. **No breaks and high-control workers** (Mark 2018; C). Positioning against Pomodoro is fine, but 120+
   minute sessions under a block for people who control their own schedule were linked to fewer physical
   breaks and more stress.
4. **The phone gap.** Phones are where most measured self-interruption happens (Kushlev 2016; the HabitLab
   and one sec literature). The desktop block cannot touch the phone.
5. **OS notifications are not covered.** Bollingen blocks sites and apps, but desktop notifications from
   chat or email clients still arrive during sessions, which is exactly the interruption type with B-grade
   evidence.
6. **Lock-in is not validated.** Make it harder to escape a session only with care: no outcome data
   supports strong lock-in, and reactance is a plausible cause of attrition (Kovacs 2018; Lyngs 2019's
   ethics note).

### (c) Feature ideas

Each idea lists the evidence and grade, how it fits the positioning, an effort guess, and risks.

**1. Do-Not-Disturb during deep sessions** (Settings toggle, on by default)

- **What:** Turn on the OS's own DND when a session starts and restore it at the end.
- **Evidence:** Kushlev 2016 (B/C); Fitz 2019 (B); Mark 2016 on self- vs notification-driven checking (C).
- **Fit:** Excellent. It is quiet and local, and extends what blocking already does.
- **Effort:** M. GNOME has a user-level `show-banners` setting and KDE has a notification-inhibit D-Bus
  call, both user-level with no root needed. Windows and macOS have no clean public API for Focus;
  macOS may need a Shortcuts-based approach.
- **Risks:**
  - It must be crash-safe and restore the prior state, like the blocker lease.
  - Total silence raises FOMO (Fitz). Let internet windows or breaks deliver the queued notifications.
  - It is outside the "never modify system files" safety rule, which this does not violate, but it does
    change user settings, so it needs to be explicit and reversible.

**2. "Phone" line in the start form's rules, recorded per session.** Options: _other room / silent and
away / on desk / n/a_.

- **Evidence:**
  - Removing the cue and the interruptions: Kushlev 2016 (B/C) and the habit-activation logic of Lyngs
    2019 (B).
  - **Not** brain drain (D). Copy should say "fewer interruptions and less temptation", never "your
    phone drains your brain".
- **Fit:** Good. It is a ritual, not enforcement, and the honest notebook records it. The weekly review
  can show focus quality by phone placement as an n-of-1 view, labelled as correlational.
- **Effort:** S.
- **Risks:** confounding, since easier days may coincide with the phone being away. It also adds friction
  to the start form, so keep it one tap and remembered.

**3. Friction to _leave_, not to _enter_.** When the user abandons a session early, turns blocking off
mid-session, or reopens the workday after shutdown:

- **What:** show a ~10-second calm pause screen with the session's intention text and two equal buttons,
  "Back to work" and "End anyway". The reason is optional and recorded.
- **Evidence:**
  - Grüning 2023: delay plus an explicit dismiss option was the effective part, and a lecture-style
    prompt was not (B).
  - Lyngs 2020: goal reminders work but irritate (C).
  - Lyngs 2019: delay is the under-used lever.
- **Fit:** Strong. It reuses existing flows and records honestly.
- **Effort:** S–M.
- **Risks:** irritation. Keep the delay short, never repeat it in a loop, and never moralise in the copy.

**4. A local "paused here" page instead of a connection error for blocked sites** (escalating friction).

- **What:** A page showing the session intention and remaining minutes.
- **Evidence:** Grüning 2023 (B); Lyngs 2020 (C); Okeke 2018's escalation reduced time but not opens (C).
- **Effort:** L. With hosts-file blocking, HTTPS sites cannot show a custom page without certificate
  errors, so this realistically needs a browser extension, which is a new component.
- **Recommendation:** Only after 1–3. A cheaper version is to show the intention in the mini window and
  tray tooltip at all times.

**5. Blocklist and strictness changes take effect next session, and are logged.**

- **Evidence:** Kovacs 2021 drift (B); Allcott 2022 future-limit commitment (B+).
- **What:** Edits made during a session queue for the next one. The weekly review lists changes ("Removed
  youtube.com on Tue").
- **Fit:** "A notebook that records honestly" makes drift visible without forbidding it.
- **Effort:** S–M.
- **Risks:** it feels paternalistic. Let an "End session" path remain (see idea 3).

**6. Optional, local, session-only focus-window log.**

- **What:** Opt-in. During deep sessions only, record which application (not window titles or URLs by
  default) had focus and how often it switched. The end-of-session log then shows one fact next to the
  self-rating, for example "Switched apps 23 times; 81% of time in Zotero/Writer".
- **Evidence:**
  - Self-report is only moderately accurate (Parry 2021; A).
  - Window switching is a validated behavioural marker in this literature (Mark 2012).
  - Pairing logs with self-report is the recommended design (Meyer 2017; C).
  - Plain passive dashboards go unused (Collins 2014; C), which is why this should be a single number in
    an existing screen, not a dashboard.
- **Fit:** Good if it stays strictly local and off by default.
- **Effort:** M on X11, Windows and macOS. Hard on Wayland, which has no generic API to read the focused
  window; GNOME would need an extension. Treat Wayland as unsupported or partial.
- **Risks:**
  - It feels like surveillance.
  - Negative framing raises stress (TimeAware). Present it neutrally and never score it.
  - Accessibility permission prompts on macOS.

**7. Focus status signal for others.**

- **What:**
  - Optional "on session start / end" hooks: run a user command, with built-in presets for OS DND
    (idea 1).
  - A documented example for Slack/Matrix status or a USB busy-light.
- **Evidence:** FlowLight (B/C, strong retention); calm technology (design principle).
- **Fit:** OK if it stays a local hook. Built-in Slack/Matrix integrations would mean storing tokens and
  calling cloud APIs, which conflicts with "no cloud".
- **Effort:** S for hooks, M per integration.
- **Risks:** non-builders cannot write scripts, so presets matter.

**8. Accountability without a network:** "Copy this week as text" on the weekly review.

- **What:** Hours vs target, the one goal, and next week's deep blocks as a short plain-text summary to
  send to a friend or study partner by hand.
- **Evidence:**
  - Group limiting beat individual limiting (Ko 2015; C).
  - Public commitment and "controllable peer pressure" (Lee 2021; C).
  - Body doubling is unproven (D/C).
- **Fit:** Strong. It is local-first, opt-in, and adds no social graph.
- **Effort:** S.
- **Risks:** sharing self-reported numbers invites inflating them, the Goodhart problem combined with
  self-report bias.
- **Do not build live co-working.** It is off-positioning and has no evidence of effect for complex work
  (Bond & Titus).

**9. Break awareness without nagging.**

- **What:** The weekly review shows "longest stretch without a pause" and flags sessions over ~2 h with no
  pause, as information only.
- **Evidence:** Mark 2018: blocking plus high control meant fewer breaks and more stress (C).
- **Fit:** It respects "no break nagging" while being honest.
- **Effort:** S.

**10. Urge tally: optional "noticed, let it pass" framing.**

- **What:** Optional one-line onboarding copy for the D key: "Notice the urge, press D, let it pass."
- **Evidence:** Urge surfing (C), self-efficacy (Lyngs 2019, theory).
- **What to leave as is:** Keep the tally note-free and never set a target for it. Weekly-review
  clustering is already the right use.
- **Effort:** S.
- **Risk:** turning urges into a score to minimise or maximise.

**ADHD / neurodivergent users.** Do not market Bollingen as an ADHD tool; the evidence is not there (Spiel
2022; Tan 2026). What helps everyone and costs nothing:

- one-key start;
- the mini window as visible elapsed time;
- DND (idea 1);
- leave-friction rather than lock-in (idea 3);
- not punishing broken streaks.

Body doubling can stay outside the app (Focusmate etc.). Bollingen can record "with a body double" as a
location or rule value so users can see its effect on their own sessions.

## 4. References

- Allcott, H., Gentzkow, M., & Song, L. (2022). Digital addiction. _American Economic Review_, 112(7),
  2424–2463. https://doi.org/10.1257/aer.20210867
- Ara, Z., Rahim, I. B., Zhou, P., Yu, L., Esmaeili, B., Yu, L.-F., & Hong, S. R. (2025). You are not
  alone: Designing body doubling for ADHD in virtual reality. arXiv:2509.12153 (preprint, not
  peer-reviewed). https://arxiv.org/abs/2509.12153
- Bond, C. F., & Titus, L. J. (1983). Social facilitation: A meta-analysis of 241 studies. _Psychological
  Bulletin_, 94(2), 265–292. https://pubmed.ncbi.nlm.nih.gov/6356198/
- Böttger, T., Poschik, M., & Zierer, K. (2023). Does the brain drain effect really exist? A
  meta-analysis. _Behavioral Sciences_, 13(9), 751. https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10525686/
- Bowen, S., & Marlatt, A. (2009). Surfing the urge: Brief mindfulness-based intervention for college
  student smokers. _Psychology of Addictive Behaviors_, 23(4), 666–671.
  https://pubmed.ncbi.nlm.nih.gov/20025372/
- Collins, E. I. M., Cox, A. L., Bird, J., & Cornish-Tresstail, C. (2014). Barriers to engagement with a
  personal informatics productivity tool. _OzCHI '14_, 370–379. https://doi.org/10.1145/2686612.2686668
- Eagle, T., & Ringland, K. E. (2024). "It was something I naturally found worked and heard about later":
  Body doubling among neurodivergent people. _ACM TACCESS_. https://doi.org/10.1145/3689648 (details from
  secondary sources)
- Fitz, N., Kushlev, K., Jagannathan, R., Lewis, T., Paliwal, D., & Ariely, D. (2019). Batching
  smartphone notifications can improve well-being. _Computers in Human Behavior_, 101, 84–94.
  https://doi.org/10.1016/j.chb.2019.07.016
- Grüning, D. J., Riedel, F., & Lorenz-Spreen, P. (2023). Directing smartphone use through the self-nudge
  app one sec. _PNAS_, 120(8). https://pmc.ncbi.nlm.nih.gov/articles/PMC9974409
- Haliburton, L., Grüning, D. J., Riedel, F., Schmidt, A., & Terzimehić, N. (2024). A longitudinal
  in-the-wild investigation of design frictions to prevent smartphone overuse. _CHI '24_.
  https://doi.org/10.1145/3613904.3642370
- Hartanto, A., et al. (2024). The effect of mere presence of smartphone on cognitive functions: A
  four-level meta-analysis. _Technology, Mind, and Behavior_, 5(1). https://doi.org/10.1037/tmb0000123
- Hartmann, M., et al. (2020). Smartphone presence and memory (title not verified). _Consciousness and
  Cognition_, 86. https://sonar.unidistance.ch/fernuni/documents/322142
- Hiniker, A., Hong, S. R., Kohno, T., & Kientz, J. A. (2016). MyTime: Designing and evaluating an
  intervention for smartphone non-use. _CHI '16_, 4746–4757.
  https://homes.cs.washington.edu/~yoshi/papers/MyTimeCameraReady.pdf (2-week deployment, n = 23; reduced
  time on self-identified poor-use apps; C)
- Kim, Y.-H., Jeon, J. H., Choe, E. K., Lee, B., Kim, K., & Seo, J. (2016). TimeAware: Leveraging framing
  effects to enhance personal productivity. _CHI '16_, 272–283.
  https://terpconnect.umd.edu/~choe/download/CHI-2016-Kim-TimeAware.pdf
- Ko, M., et al. (2015). NUGU: A group-based intervention app for improving
  self-regulation of limiting smartphone use. _CSCW '15_, 1235–1245.
  https://doi.org/10.1145/2675133.2675244
- Ko, M., Choi, S., Yatani, K., & Lee, U. (2016). Lock n' LoL: Group-based limiting assistance app to
  mitigate smartphone distractions in group activities. _CHI '16_, 998–1010.
  https://ic.kaist.ac.kr/files/papers/ko2016lock.pdf
- Kovacs, G., Wu, Z., & Bernstein, M. S. (2018). Rotating online behavior change interventions increases
  effectiveness but also increases attrition. _PACM HCI 2 (CSCW)_, Article 95.
  https://hci.stanford.edu/publications/paper.php?id=351
- Kovacs, G., Wu, Z., & Bernstein, M. S. (2021). Not now, ask later: Users weaken their behavior change
  regimen over time, but expect to re-strengthen it imminently. _CHI '21_.
  https://doi.org/10.1145/3411764.3445695
- Kushlev, K., & Dunn, E. W. (2015). Checking email less frequently reduces stress. _Computers in Human
  Behavior_, 43, 220–228. https://doi.org/10.1016/j.chb.2014.11.005
- Kushlev, K., Proulx, J., & Dunn, E. W. (2016). "Silence your phones": Smartphone notifications increase
  inattention and hyperactivity symptoms. _CHI '16_. https://www.interruptions.net/literature/Kushlev-CHI16.pdf
- Lee, Y., Chung, J. J. Y., Song, J. Y., Chang, M., & Kim, J. (2021). Personalizing ambience and
  illusionary presence: How people use "study with me" videos to create effective studying environments.
  _CHI '21_. https://jyskwon.github.io/publications/CHI2021_SWM.pdf
- Lukoff, K., Lyngs, U., Shirokova, K., et al. (2023). SwitchTube: A proof-of-concept system introducing
  "adaptable commitment interfaces" as a tool for digital wellbeing. _CHI '23_.
  https://doi.org/10.1145/3544548.3580703
- Lyngs, U., Lukoff, K., Slovak, P., Binns, R., Slack, A., Inzlicht, M., Van Kleek, M., & Shadbolt, N.
  (2019). Self-control in cyberspace: Applying dual systems theory to a review of digital self-control
  tools. _CHI '19_. https://arxiv.org/abs/1902.00157
- Lyngs, U., et al. (2020). "I just want to hack myself to not get distracted": Evaluating design
  interventions for self-control on Facebook. _CHI '20_. https://arxiv.org/abs/2001.04180
- Mark, G., Voida, S., & Cardello, A. (2012). "A pace not dictated by electrons": An empirical study of
  work without email. _CHI '12_, 555–564. https://doi.org/10.1145/2207676.2207754
- Mark, G., Iqbal, S. T., Czerwinski, M., Johns, P., & Sano, A. (2016). Email duration, batching and
  self-interruption: Patterns of email use on productivity and stress. _CHI '16_, 1717–1728.
  https://www.microsoft.com/en-us/research/?p=238239
- Mark, G., Czerwinski, M., & Iqbal, S. T. (2018). Effects of individual differences in blocking workplace
  distractions. _CHI '18_, Paper 92. https://doi.org/10.1145/3173574.3173666
- Meyer, A. N., Murphy, G. C., Zimmermann, T., & Fritz, T. (2017). Design recommendations for
  self-monitoring in the workplace: Studies in software development. _PACM HCI 1 (CSCW)_, Article 79.
  https://www.zora.uzh.ch/server/api/core/bitstreams/f6202968-ef6f-406e-8cec-df836cf77231/content
- Monge Roffarello, A., & De Russis, L. (2019). The race towards digital wellbeing: Issues and
  opportunities. _CHI '19_. https://doi.org/10.1145/3290605.3300616
- Monge Roffarello, A., & De Russis, L. (2023). Achieving digital wellbeing through digital self-control
  tools: A systematic review and meta-analysis. _ACM TOCHI_, 30(4), Article 53.
  https://doi.org/10.1145/3571810 (exact counts and effect size unverified)
- Monge Roffarello, A., Lukoff, K., & De Russis, L. (2023). Defining and identifying attention capture
  deceptive designs in digital interfaces. _CHI '23_. https://iris.polito.it/handle/11583/2978380
- Okeke, F., Sobolev, M., Dell, N., & Estrin, D. (2018). Good vibrations: Can a digital nudge reduce
  digital overload? _MobileHCI '18_. https://doi.org/10.1145/3229434.3229463
- Parry, D. A., Davidson, B. I., Sewall, C. J. R., Fisher, J. T., Mieczkowski, H., & Quintana, D. S.
  (2021). A systematic review and meta-analysis of discrepancies between logged and self-reported digital
  media use. _Nature Human Behaviour_, 5, 1535–1547. https://doi.org/10.1038/s41562-021-01117-5
- Parry, D. A. (2024). Does the mere presence of a smartphone impact cognitive performance? A
  meta-analysis of the "brain drain effect". _Media Psychology_, 27(5), 737–762.
  https://doi.org/10.1080/15213269.2023.2286647
- Pielot, M., & Rello, L. (2017). Productive, anxious, lonely: 24 hours without push notifications.
  _MobileHCI '17_. https://doi.org/10.1145/3098279.3098526
- Replication of Ward et al. (2017): "Reexamining the 'brain drain' effect" (2022). _Acta Psychologica_,
  230, 103717. https://pubmed.ncbi.nlm.nih.gov/36007374/ (authors not verified from the record)
- Spiel, K., Hornecker, E., Williams, R. M., & Good, J. (2022). ADHD and technology research —
  investigated by neurodivergent readers. _CHI '22_. https://doi.org/10.1145/3491102.3517592
- Tan, V., Jost, L., Gerken, J., & Pascher, M. (2026). Preliminary results of a scoping review on
  assistive technologies for adults with ADHD. arXiv:2601.21791 (workshop paper).
  https://arxiv.org/html/2601.21791v1
- Ward, A. F., Duke, K., Gneezy, A., & Bos, M. W. (2017). Brain drain: The mere presence of one's own
  smartphone reduces available cognitive capacity. _Journal of the Association for Consumer Research_,
  2(2). https://doi.org/10.1086/691462
- Weiser, M., & Brown, J. S. (1995/1996). Designing calm technology. Xerox PARC.
  https://www.johnseelybrown.com/calmtech
- Züger, M., et al. (2017). Reducing interruptions at work: A large-scale field study of FlowLight.
  _CHI '17_. https://doi.org/10.1145/3025453.3025662
- Not verified / not used as evidence: Zajonc (1965, _Science_) and Triplett (1898, _American Journal of
  Psychology_) are cited only as historical background. No peer-reviewed Focusmate study was found.
