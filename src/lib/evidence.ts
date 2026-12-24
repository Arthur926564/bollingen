/** How sure studies let us be that a practice helps. */
export type Strength = "strong" | "moderate" | "thin" | "none";

export const STRENGTH: Record<Strength, string> = {
  strong: "Strong: many studies agree",
  moderate: "Moderate: probably real, but small, indirect or narrowly tested",
  thin: "Thin: one or two papers, or only an analogy",
  none: "No good evidence",
};

export interface Claim {
  /** What Bollingen has you do. */
  practice: string;
  strength: Strength;
  /** What was found, in plain words, with the size and the number of people or studies. */
  found: string;
  /** What that does not show. Never empty: every study here has a limit that matters. */
  limits: string;
  sources: { cite: string; doi: string }[];
}

/** Said wherever the evidence is shown. */
export const UNTESTED =
  "These are studies of the practices, not of Bollingen: nobody has tested whether this app makes people focus better. Many were done in labs, with students, or on health habits.";

/** For the sizes quoted in the claims. */
export const SIZES =
  "d and r say how large an effect is. For d, 0.2 is small and 0.5 medium; for r, 0.1 is small and 0.3 medium.";

export interface Evidence {
  title: string;
  claims: Claim[];
}

/**
 * The research behind each screen, for its "Why?" and for `docs/evidence.md`, which a test writes
 * from this list. The grades come from `docs/research/`; a claim changes there first.
 */
export const EVIDENCE = {
  focus: {
    title: "Why sessions work this way",
    claims: [
      {
        practice: "Say what you will produce before you start",
        strength: "thin",
        found:
          "In lab experiments, people given a specific target reacted faster on a dull attention task, and their attention faded less over time.",
        limits:
          "It still faded, and other goals and rewards in the same paper made no difference. The targets were for a lab task, not a piece of work to produce.",
        sources: [{ cite: "Robison, Unsworth & Brewer 2021", doi: "10.1037/xhp0000926" }],
      },
      {
        practice: "Stay on one thing, and note where you stopped",
        strength: "moderate",
        found:
          "After leaving a task unfinished, people keep thinking about it and do the next one worse. A short note on where they were and what comes next reduced that, when people expected to be rushed on their return.",
        limits:
          "The note was tested in small studies from one research group, and only for its effect on the next task, not on coming back.",
        sources: [
          { cite: "Leroy 2009", doi: "10.1016/j.obhdp.2009.04.002" },
          { cite: "Leroy & Glomb 2018", doi: "10.1287/orsc.2017.1184" },
          { cite: "Newton et al. 2020", doi: "10.1037/apl0000428" },
        ],
      },
      {
        practice: "Write a short log when you finish",
        strength: "moderate",
        found:
          "Across 138 randomised studies (about 20,000 people), keeping track of progress helped people reach their goals: a small to medium effect (d = 0.40), larger when it was written down.",
        limits:
          "Most of the goals were about health, such as losing weight or quitting smoking. A log of each work session has not been tested.",
        sources: [{ cite: "Harkin et al. 2016", doi: "10.1037/bul0000025" }],
      },
      {
        practice: "Sessions of 90 minutes",
        strength: "none",
        found:
          "The 90-minute default is only a starting point. We found no good evidence that focus runs in 90-minute cycles. Two small student studies of Pomodoro-style breaks disagree.",
        limits:
          "Use the length that suits you: after a few sessions, the start form compares what you planned with what the timer measured.",
        sources: [
          { cite: "Biwer et al. 2023", doi: "10.1111/bjep.12593" },
          { cite: "Smits, Wenzel & de Bruin 2025", doi: "10.3390/bs15070861" },
        ],
      },
    ],
  },
  plan: {
    title: "Why plan the day in blocks",
    claims: [
      {
        practice: "Manage your time on purpose",
        strength: "moderate",
        found:
          "Across 158 studies (over 53,000 people), those who manage their time do somewhat better at work and in their studies (r = 0.26), and feel better.",
        limits:
          "Mostly surveys, so it could also run the other way: people who are doing well may plan more. Few studies tested teaching people to do it.",
        sources: [{ cite: "Aeon, Faber & Panaccio 2021", doi: "10.1371/journal.pone.0245066" }],
      },
      {
        practice: "Give focused work its own time in the calendar",
        strength: "thin",
        found:
          "In one randomised study, office workers who had focus time booked in their calendars felt more absorbed in their work, and were active on their computers about 20 minutes less a day. They also rated their performance higher, but that could be chance.",
        limits:
          "89 people at one company, over four weeks, mostly their own ratings, run largely by the company that sells the feature. Planning every minute of the day, as the book asks, has not been tested.",
        sources: [{ cite: "Das Swain et al. 2023", doi: "10.1145/3544548.3581326" }],
      },
    ],
  },
  scoreboard: {
    title: "Why the score looks like this",
    claims: [
      {
        practice: "Follow your hours against a goal",
        strength: "strong",
        found:
          "Across 138 randomised studies, keeping track of progress helped people reach their goals (d = 0.40).",
        limits: "Mostly health goals. More hours logged is not the same as better work.",
        sources: [{ cite: "Harkin et al. 2016", doi: "10.1037/bul0000025" }],
      },
      {
        practice: "Count weeks on target, so one missed week doesn't reset the main number",
        strength: "thin",
        found:
          "In seven studies, people shown a broken streak were less likely to carry on than people shown an unbroken one, most of all when they blamed themselves.",
        limits:
          "One paper, from consumer research. Counting weeks out of 12 instead has not been tested.",
        sources: [{ cite: "Silverman & Barasch 2023", doi: "10.1093/jcr/ucac029" }],
      },
    ],
  },
  shutdown: {
    title: "Why end the day with a ritual",
    claims: [
      {
        practice: "End the workday clearly, so work stays out of the evening",
        strength: "moderate",
        found:
          "Across 91 studies (38,000 people), those who switch off from work in their free time feel better.",
        limits:
          "Mostly surveys: they show that the two go together, not which causes which. They did not test a shutdown ritual.",
        sources: [{ cite: "Wendsche & Lohmann-Haislah 2017", doi: "10.3389/fpsyg.2016.02072" }],
      },
      {
        practice: "Write the next step for what is unfinished",
        strength: "thin",
        found:
          "In a study of 103 employees, planning where, when and how to finish open tasks helped them switch off, but only those who usually find it hard.",
        limits:
          "A later two-week field experiment found no benefit from such plans overall, and people who already plan a lot switched off less. When you log a session, Bollingen asks only for the next step, not where and when. Saying a closing phrase has not been tested.",
        sources: [
          { cite: "Smit 2016", doi: "10.1111/joop.12137" },
          { cite: "van Eerde et al. 2023", doi: "10.1007/s41542-022-00135-7" },
        ],
      },
    ],
  },
  review: {
    title: "Why review the week",
    claims: [
      {
        practice: "Look back at real sessions, good and bad",
        strength: "moderate",
        found:
          "Across 46 groups studied (about 2,100 people), looking back at specific events and records improved performance by about 25%.",
        limits:
          "Usually someone led the discussion. In the only two comparisons without a leader (53 people), the gain was about 10%. Many studies were not randomised.",
        sources: [{ cite: "Tannenbaum & Cerasoli 2013", doi: "10.1177/0018720812448394" }],
      },
      {
        practice: "Turn one lesson into an if-then plan",
        strength: "moderate",
        found:
          "Plans such as “if it's 14:00 and I want to check the news, then I'll take a walk” helped across 642 tests (d = 0.27 to 0.66, depending on what was measured).",
        limits:
          "Studies that found nothing are often not published, so the real effect is probably smaller. Few tests were about desk work.",
        sources: [
          { cite: "Sheeran, Listrom & Gollwitzer 2025", doi: "10.1080/10463283.2024.2334563" },
        ],
      },
    ],
  },
  blocking: {
    title: "Why block sites and apps",
    claims: [
      {
        practice: "Block distractions instead of relying on willpower",
        strength: "moderate",
        found:
          "In a randomised trial with 467 people, blocking the internet on their phones for two weeks improved a measured attention test a little, and wellbeing more.",
        limits:
          "Only about one in four kept the block on for at least 10 of the 14 days, and people knew whether they were blocked. That was about phones. On computers, 32 office workers rated their focus higher with distracting sites blocked, but those with most control over their work took fewer breaks and were more stressed. In an unpublished trial with 455 online workers (Marotta & Acquisti 2017), sites blocked for them raised hourly earnings; people left to choose their own blocks, as here, used them little and showed no clear difference.",
        sources: [
          { cite: "Castelo et al. 2025", doi: "10.1093/pnasnexus/pgaf017" },
          { cite: "Mark, Czerwinski & Iqbal 2018", doi: "10.1145/3173574.3173666" },
        ],
      },
      {
        practice: "Keep the list as strict as you set it",
        strength: "none",
        found:
          "Records of over 8,000 people using a similar tool show that they tend to start strict and loosen it over time, while many still expect to go back.",
        limits: "It shows what people do, not whether a stricter list works better.",
        sources: [{ cite: "Kovacs, Wu & Bernstein 2021", doi: "10.1145/3411764.3445695" }],
      },
    ],
  },
} satisfies Record<string, Evidence>;
