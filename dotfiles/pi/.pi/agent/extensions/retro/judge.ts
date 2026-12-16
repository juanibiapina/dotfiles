export type Turn = {
	earlierRequest: string;
	agentReply: string;
	skillsLoaded: string[];
	userMessage: string;
};

export const TAGS = ["upset", "wrong", "handoff", "skill", "rule", "scope", "unclear", "asked"] as const;
export type Tag = (typeof TAGS)[number];

const MODEL = "jev-1.14.0";
const VERSION = 2;
const THRESHOLD = 0.7;

const CONTEXT =
	"A person works with an AI coding agent in a chat. `earlier_request` is what the person asked before, `agent_reply` is the agent's last answer to it, and `user_message` is what the person wrote next.";

const noul = (question: string, yes: string, no: string) => ({
	type: "noul",
	instructions: `${CONTEXT} ${question}`,
	criteria: { true: yes, false: no },
});

const QUESTIONS = {
	says_agent_wrong: noul(
		"Does `user_message` say the agent did something wrong or did not do what was asked?",
		"The person points out a mistake, a wrong action, a misunderstanding, or something the agent left out.",
		"The person gives a new instruction, asks a question, answers the agent, or reports on the world, without saying the agent erred.",
	),
	frustrated_with_agent: noul(
		"Is the person annoyed or frustrated with the agent in `user_message`?",
		'The tone toward the agent is irritated: swearing at it, "wtf", "dude", capitals, exasperated questions.',
		"The tone toward the agent is calm or friendly, even when correcting it, or the annoyance is about something else such as a device, a price, or another person.",
	),
	should_have_chosen_tool: noul(
		"Does `user_message` tell the agent to use a skill, tool, or command that it should have used on its own in `agent_reply`?",
		'The agent\'s work went wrong or stalled, and the person names the skill, tool, or command that would have avoided it, as in "try again, use gob" after a failed run, or "did you use the develop skill?".',
		'The person adds a next step and names the skill or tool for it, such as "commit, then use the refactor skill", or names no skill or tool.',
	),
	standing_rule: noul(
		"Does `user_message` state a rule or preference meant for all future work, beyond this one task?",
		'The person states how things should always or never be done, such as "we always…", "never…", "PRs should…".',
		"The instruction is about this task only.",
	),
	asks_if_skill_exists: noul(
		"Does `user_message` say no skill exists for some work, or ask whether one exists?",
		'The person says there is no skill for something, asks for a new skill, or asks if a skill exists, as in "is there a scrut skill?".',
		"The person asks the agent to use or follow a skill that exists, or mentions no skill.",
	),
	skill_not_followed: noul(
		"Does `user_message` say the agent did not use or follow a skill?",
		"The person asks whether the agent used a skill, or says the work does not follow what a skill says.",
		"The person asks for a skill for the next step, asks to change a skill, or mentions no skill.",
	),
	skill_content_wrong: noul(
		"Does `user_message` ask to change what a skill says?",
		"The person criticises the text of a skill or asks to edit it.",
		"The person does not ask to change a skill's text; asking the agent to use or follow a skill does not count.",
	),
	unneeded_question: noul(
		"Does `user_message` say the agent did not need to ask what it asked in `agent_reply`?",
		"The person says the question was unnecessary or that the agent should have known the answer.",
		"The person answers the question, or `agent_reply` asked nothing.",
	),
	did_too_much: noul(
		"Does `user_message` say the agent did or proposed more than was needed?",
		"The person says the agent's change, design, or plan is bigger than needed: too many changes, too many pieces, extra steps.",
		'The person keeps the scope, adds to it, or only tells the agent what to do next, such as "make the change, no reply".',
	),
	hard_to_understand: noul(
		"Does `user_message` say `agent_reply` was hard to understand?",
		"The person says the reply or change is confusing, too long, or too much to follow.",
		"The person understood the reply.",
	),
	told_to_do_it_itself: noul(
		"Does `user_message` tell the agent to do a step itself that `agent_reply` left to the person or did not do?",
		'The agent asked the person to run, click, check, sign in, paste or decide something it could do, said it could not do it, or stopped short of it, and the person tells it to do that step itself, as in "you have access to the browser, click it yourself" or "run the command yourself".',
		'The person gives a new task, does the step themselves, answers a question about what they want, or tells the agent not to do something itself, as in "don\'t reply yourself".',
	),
};

type QuestionId = keyof typeof QUESTIONS;

const TAG_ANSWERS: Record<Tag, QuestionId[]> = {
	upset: ["frustrated_with_agent"],
	wrong: ["says_agent_wrong"],
	handoff: ["told_to_do_it_itself"],
	skill: ["should_have_chosen_tool", "asks_if_skill_exists", "skill_not_followed", "skill_content_wrong"],
	rule: ["standing_rule"],
	scope: ["did_too_much"],
	unclear: ["hard_to_understand"],
	asked: ["unneeded_question"],
};

type State = {
	earlier_request: string;
	agent_reply: string;
	skills_the_agent_loaded: string[] | "none";
	user_message: string;
};

export type Judgment = {
	model: typeof MODEL;
	version: number;
	answers: Record<QuestionId, number>;
	tags: Tag[];
	state: State;
};

const clip = (text: string, max: number) =>
	text.length <= max ? text : `${text.slice(0, max / 2)}\n[…]\n${text.slice(-max / 2)}`;

const stateOf = (turn: Turn): State => ({
	earlier_request: clip(turn.earlierRequest, 2000),
	agent_reply: clip(turn.agentReply, 6000),
	skills_the_agent_loaded: turn.skillsLoaded.length ? turn.skillsLoaded : "none",
	user_message: turn.userMessage,
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function ask(state: State, apiKey: string) {
	for (let attempt = 0; ; attempt++) {
		const response = await fetch("https://api.typesafe.ai/v1/systemone", {
			method: "POST",
			headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
			body: JSON.stringify({ model: MODEL, state, questions: QUESTIONS }),
		});
		if (response.status === 429 && attempt < 4) {
			const retryAfter = Number(response.headers.get("retry-after"));
			await sleep(retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt);
			continue;
		}
		if (!response.ok) throw new Error(`TypeSafe ${response.status}: ${(await response.text()).slice(0, 200)}`);
		return (await response.json()) as { answers: Record<string, { noul?: number }> };
	}
}

export async function judge(turn: Turn, apiKey: string): Promise<Judgment> {
	const state = stateOf(turn);
	const { answers: raw } = await ask(state, apiKey);
	const answers = {} as Record<QuestionId, number>;
	for (const id of Object.keys(QUESTIONS) as QuestionId[]) {
		const value = raw?.[id]?.noul;
		if (typeof value !== "number") throw new Error(`TypeSafe gave no answer to ${id}`);
		answers[id] = value;
	}
	const tags = TAGS.filter((tag) => TAG_ANSWERS[tag].some((id) => answers[id] >= THRESHOLD));
	return { model: MODEL, version: VERSION, answers, tags, state };
}
