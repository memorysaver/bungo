#!/usr/bin/env node
import { createHash, randomBytes } from "node:crypto";
import * as os from "node:os";
import { execFileSync, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import * as fs from "node:fs";
import * as path from "node:path";
import { posix } from "node:path";
// src/core/errors.ts
var BungoError = class extends Error {
	code;
	exit;
	details;
	constructor(code, message, exit, details) {
		super(message);
		this.name = "BungoError";
		this.code = code;
		this.exit = exit;
		this.details = details;
	}
};
function checkFailed(code, message, details) {
	return new BungoError(code, message, 1, details);
}
function configError(code, message, details) {
	return new BungoError(code, message, 2, details);
}
function notReady(code, message, details) {
	return new BungoError(code, message, 3, details);
}
function conflict(code, message, details) {
	return new BungoError(code, message, 4, details);
}
// src/hc/client.ts
/**
* Methods a run needs. A core that lacks one cannot be used; bungo does not
* guess. `terminal.read` is how the host sees that an agent really started,
* `terminal.keys` answers a folder-trust dialog, and `terminal.kill` ends an
* agent the host gave up on, so none is left behind.
*/
const REQUIRED_METHODS = [
	"hello",
	"terminal.run",
	"terminal.get",
	"terminal.list",
	"terminal.read",
	"terminal.keys",
	"terminal.kill"
];
/** hc answered with a JSON-RPC error. `kind` is hc's stable `data.kind`. */
var HcRpcError = class extends Error {
	kind;
	rpcCode;
	constructor(kind, rpcCode, message) {
		super(message);
		this.name = "HcRpcError";
		this.kind = kind;
		this.rpcCode = rpcCode;
	}
};
/**
* The connection ended before an answer arrived. Whatever was sent may or may
* not have happened: the caller must reconcile, never blindly resend.
*/
var HcTransportError = class extends Error {
	constructor(message) {
		super(message);
		this.name = "HcTransportError";
	}
};
// src/hc/jsonrpc.ts
/**
* HcClient over a line transport: plain mode, one JSON-RPC 2.0 message per
* line. Notifications on the same connection are ignored; bungo judges
* completion from terminal state and the result file, not from events.
*/
function record(value) {
	return value !== null && typeof value === "object" ? value : {};
}
function toTerminal(raw) {
	const t = record(raw);
	const status = record(t["status"]);
	const labels = {};
	for (const [key, value] of Object.entries(record(t["labels"]))) if (typeof value === "string") labels[key] = value;
	return {
		address: typeof t["address"] === "string" ? t["address"] : "",
		name: typeof t["name"] === "string" ? t["name"] : null,
		state: typeof t["state"] === "string" ? t["state"] : "unknown",
		status: typeof status["state"] === "string" ? status["state"] : null,
		turn: typeof t["turn"] === "number" ? t["turn"] : 0,
		labels,
		exit_code: typeof t["exit_code"] === "number" ? t["exit_code"] : null
	};
}
var JsonRpcHcClient = class {
	transport;
	pending = /* @__PURE__ */ new Map();
	nextId = 1;
	closed = null;
	constructor(transport) {
		this.transport = transport;
		transport.onLine((line) => this.handleLine(line));
		transport.onClose((reason) => {
			this.closed = reason;
			for (const waiter of this.pending.values()) waiter.reject(new HcTransportError(`hc connection closed: ${reason}`));
			this.pending.clear();
		});
	}
	handleLine(line) {
		if (line.trim() === "") return;
		let message;
		try {
			message = record(JSON.parse(line));
		} catch {
			return;
		}
		const id = message["id"];
		if (typeof id !== "number") return;
		const waiter = this.pending.get(id);
		if (!waiter) return;
		this.pending.delete(id);
		if (message["error"] !== void 0) {
			const error = record(message["error"]);
			const kind = record(error["data"])["kind"];
			waiter.reject(new HcRpcError(typeof kind === "string" ? kind : "unknown", typeof error["code"] === "number" ? error["code"] : 0, typeof error["message"] === "string" ? error["message"] : "hc error"));
			return;
		}
		waiter.resolve(message["result"]);
	}
	call(method, params) {
		if (this.closed !== null) return Promise.reject(new HcTransportError(`hc connection closed: ${this.closed}`));
		const id = this.nextId++;
		return new Promise((resolve, reject) => {
			this.pending.set(id, {
				resolve,
				reject
			});
			try {
				this.transport.send(JSON.stringify({
					jsonrpc: "2.0",
					id,
					method,
					params
				}));
			} catch (error) {
				this.pending.delete(id);
				reject(new HcTransportError(error instanceof Error ? error.message : String(error)));
			}
		});
	}
	async hello() {
		const result = record(await this.call("hello", {
			generation: 1,
			framed: false
		}));
		const methods = Array.isArray(result["methods"]) ? result["methods"].filter((m) => typeof m === "string") : [];
		const coreId = record(result["core"])["id"];
		return {
			version: typeof result["version"] === "string" ? result["version"] : "unknown",
			generation: typeof result["generation"] === "number" ? result["generation"] : 0,
			core_id: typeof coreId === "string" ? coreId : null,
			methods
		};
	}
	async run(params) {
		const raw = await this.call("terminal.run", {
			argv: params.argv,
			cwd: params.cwd,
			name: params.name,
			labels: params.labels,
			env: params.env,
			wait: false,
			no_parent: true,
			keep: false,
			rm: false
		});
		const first = record(raw)["first_message"];
		const fm = record(first);
		return {
			...toTerminal(raw),
			first_message: first === null || first === void 0 ? null : {
				sent: fm["sent"] === true,
				started: typeof fm["started"] === "boolean" ? fm["started"] : null,
				turn: typeof fm["turn"] === "number" ? fm["turn"] : null
			}
		};
	}
	async get(address) {
		return toTerminal(await this.call("terminal.get", { terminal: address }));
	}
	async list(labels) {
		const result = record(await this.call("terminal.list", {
			all: true,
			labels
		}));
		return (Array.isArray(result["terminals"]) ? result["terminals"] : []).map(toTerminal);
	}
	async read(address, lines) {
		const result = record(await this.call("terminal.read", {
			terminal: address,
			lines
		}));
		return {
			text: typeof result["text"] === "string" ? result["text"] : "",
			complete: result["complete"] === true
		};
	}
	async keys(address, keys) {
		await this.call("terminal.keys", {
			terminal: address,
			keys
		});
	}
	async interrupt(address) {
		await this.call("terminal.interrupt", { terminal: address });
	}
	async kill(address) {
		await this.call("terminal.kill", { terminal: address });
	}
	async close() {
		await this.transport.close();
	}
};
// src/hc/stdio.ts
/**
* Line transport over `hc connect`: stdin and stdout pipes, no shell.
* Connecting may start the hc core, so nothing that is only a preview may
* call this.
*/
function connectHc(config) {
	const child = spawn(config.executable, config.args ?? ["connect"], {
		stdio: [
			"pipe",
			"pipe",
			"ignore"
		],
		shell: false
	});
	const lineHandlers = [];
	const closeHandlers = [];
	let closed = false;
	const fireClose = (reason) => {
		if (closed) return;
		closed = true;
		for (const handler of closeHandlers) handler(reason);
	};
	createInterface({ input: child.stdout }).on("line", (line) => {
		for (const handler of lineHandlers) handler(line);
	});
	child.on("error", (error) => fireClose(error.message));
	child.on("exit", (code, signal) => fireClose(signal ? `signal ${signal}` : `exit ${code ?? "unknown"}`));
	child.stdin.on("error", (error) => fireClose(error.message));
	return {
		send(line) {
			if (closed) throw new Error("hc connection is closed");
			child.stdin.write(`${line}\n`);
		},
		onLine(handler) {
			lineHandlers.push(handler);
		},
		onClose(handler) {
			closeHandlers.push(handler);
		},
		close() {
			return new Promise((resolve) => {
				if (closed) {
					resolve();
					return;
				}
				child.once("exit", () => resolve());
				child.stdin.end();
			});
		}
	};
}
// src/adapters/index.ts
/**
* Agent adapters: turn {model, effort, permissions} into the argv of one agent
* CLI, always in interactive mode. An adapter never swaps the model, never
* falls back to another agent, and never claims an isolation it cannot give:
* the write boundary is enforced by the host when it checks the candidate dir.
*
* Nobody sits at a worker's terminal, so every adapter passes its CLI's flag
* for running without permission prompts. The flag names were read from each
* CLI's own `--help`. A worker runs in a run dir the host made for it, and
* the host reads nothing but its candidate dir.
*/
/** The permission modes a route may name. */
const PERMISSION_MODES = [
	"auto",
	"acceptEdits",
	"bypassPermissions"
];
/**
* The mode used when a route names none. Auto approves edits and safe
* commands in the run dir; it never silently turns on bypass mode.
*/
const DEFAULT_PERMISSION_MODE = "auto";
/** Resolve a route's permission mode, or the safe default when it names none. */
function resolvePermissionMode(value) {
	if (value === void 0) return DEFAULT_PERMISSION_MODE;
	if (typeof value === "string" && PERMISSION_MODES.includes(value)) return value;
	throw configError("invalid_route", `permission_mode must be one of ${PERMISSION_MODES.map((m) => `"${m}"`).join(", ")}; bungo does not substitute another mode.`);
}
/**
* Text of the folder-trust and permission dialogs the agent CLIs bungo knows
* open at startup. Such a dialog waits for a person, and nobody sits at a
* worker's terminal: when one is on screen and the adapter has no answer for
* it, or the answer does not close it, the run fails at once instead of
* waiting out the start timeout. Matched without regard to case.
*/
const TRUST_PROMPT_TEXTS = [
	"trust this folder",
	"quick safety check",
	"do you trust the contents",
	"do you trust the files"
];
/** Effort value meaning "the model id already says it"; adapters emit no effort flag for it. */
const MODEL_ENCODED = "model-encoded";
/**
* Variables that would let a worker reach the hc API or mistake itself for
* the host. They are blanked in the worker's environment. This lowers the
* chance of accidents; it is not a sandbox.
*/
const SCRUBBED_ENV = [
	"HC_SOCKET",
	"HC_SESSION",
	"HC_TERMINAL_ID",
	"HC_PARENT",
	"BUNGO_PROJECT"
];
function requireValue(kind, name, value) {
	if (value.trim() === "") throw configError("invalid_route", `${kind}: ${name} is required; bungo does not pick one.`);
}
const ADAPTERS = {
	claude: {
		kind: "claude",
		buildArgv(launch) {
			requireValue("claude", "model", launch.model);
			requireValue("claude", "effort", launch.effort);
			if (launch.permissions.sandbox !== "agent-default") throw configError("sandbox_unsupported", "claude: no filesystem sandbox flag is used by this adapter. Use sandbox \"agent-default\"; the host checks the candidate dir.");
			const mode = resolvePermissionMode(launch.permissionMode);
			const argv = mode === "bypassPermissions" ? [
				"claude",
				"--dangerously-skip-permissions",
				"--model",
				launch.model
			] : [
				"claude",
				"--permission-mode",
				mode,
				"--model",
				launch.model
			];
			if (launch.effort !== "model-encoded") argv.push("--effort", launch.effort);
			argv.push("--", launch.firstMessage);
			return argv;
		},
		unattendedFlag: "--permission-mode",
		trustDialog: {
			text: "trust this folder",
			option: "Yes, I trust this folder",
			cursor: "❯",
			move: ["down"],
			keys: ["enter"]
		},
		discovery: {
			ancestorFiles: [
				"CLAUDE.md",
				"CLAUDE.local.md",
				"AGENTS.md"
			],
			ancestorDirs: [".claude/skills", ".agents/skills"],
			homePaths: [".claude/CLAUDE.md", ".claude/skills"]
		}
	},
	codex: {
		kind: "codex",
		buildArgv(launch) {
			requireValue("codex", "model", launch.model);
			requireValue("codex", "effort", launch.effort);
			const mode = resolvePermissionMode(launch.permissionMode);
			const argv = [
				"codex",
				"--no-daemon",
				"-m",
				launch.model
			];
			if (launch.effort !== "model-encoded") argv.push("-c", `model_reasoning_effort=${launch.effort}`);
			if (mode === "bypassPermissions" && launch.permissions.sandbox === "agent-default") argv.push("--dangerously-bypass-approvals-and-sandbox");
			else argv.push("-s", launch.permissions.sandbox === "agent-default" ? "workspace-write" : launch.permissions.sandbox, "-a", "never");
			if (launch.permissions.network) argv.push("--search");
			argv.push(launch.firstMessage);
			return argv;
		},
		unattendedFlag: "-a",
		discovery: {
			ancestorFiles: ["AGENTS.md", "AGENTS.override.md"],
			ancestorDirs: [".agents/skills", ".codex/skills"],
			homePaths: [
				".codex/AGENTS.md",
				".codex/skills",
				".agents/skills"
			]
		}
	},
	agy: {
		kind: "agy",
		buildArgv(launch) {
			requireValue("agy", "model", launch.model);
			if (launch.effort !== "model-encoded") throw configError("invalid_route", `agy: effort is part of the model id; set effort to "${MODEL_ENCODED}" instead of "${launch.effort}".`);
			if (launch.permissions.sandbox !== "agent-default") throw configError("sandbox_unsupported", "agy: its sandbox flag does not map onto these modes. Use sandbox \"agent-default\"; the host checks the candidate dir.");
			const mode = resolvePermissionMode(launch.permissionMode);
			return [
				"agy",
				...mode === "bypassPermissions" ? ["--dangerously-skip-permissions"] : ["--mode", mode === "acceptEdits" ? "accept-edits" : "auto"],
				"--settings",
				JSON.stringify({
					trustedWorkspaces: [launch.cwd],
					permissions: { allow: ["command(*)"] }
				}),
				"--model",
				launch.model,
				"--output-format",
				"stream-json",
				"--print",
				launch.firstMessage
			];
		},
		unattendedFlag: "--mode",
		trustDialog: {
			text: "trust this folder",
			option: "Yes, I trust this folder",
			cursor: ">",
			move: ["down"],
			keys: ["enter"]
		},
		discovery: {
			ancestorFiles: ["AGENTS.md", "GEMINI.md"],
			ancestorDirs: [".agents/skills"],
			homePaths: [
				".gemini/GEMINI.md",
				".gemini/skills",
				".agents/skills"
			]
		}
	}
};
function adapterFor(kind) {
	const adapter = ADAPTERS[kind];
	if (!adapter) throw configError("unknown_agent", `No adapter for agent "${kind}". Known: ${Object.keys(ADAPTERS).join(", ")}. bungo does not substitute another agent.`);
	return adapter;
}
// src/core/digest.ts
function sha256(data) {
	return createHash("sha256").update(data).digest("hex");
}
/** JSON with object keys sorted, so the same value always has the same bytes. */
function canonicalJson(value) {
	return JSON.stringify(sortValue(value));
}
function sortValue(value) {
	if (Array.isArray(value)) return value.map(sortValue);
	if (value !== null && typeof value === "object") {
		const record = value;
		const out = {};
		for (const key of Object.keys(record).sort()) if (record[key] !== void 0) out[key] = sortValue(record[key]);
		return out;
	}
	return value;
}
function digestJson(value) {
	return sha256(canonicalJson(value));
}
/**
* Digest of a folder: sorted relative path, size and sha256 of the raw bytes
* of every file. Only the files passed in count; callers decide what belongs
* to the tree.
*/
function treeDigest(files) {
	return sha256([...files].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0).map((f) => `${f.path}\0${f.size}\0${f.sha256}\n`).join(""));
}
// src/core/model.ts
/**
* The one set of names used everywhere: stage -> roles -> work packets.
*
* - A stage is a step in a story's life (`story.stage`).
* - A role is who does one piece of work inside a stage. Skills, agent routes
*   and permissions are all keyed by (stage, role).
* - A work packet is one dispatch of one role: story + stage + role + run id
*   + round + attempt.
*
* Roles are nouns from a closed list. There is no separate "step" key.
*/
const STAGES = [
	"topic",
	"outline",
	"copy",
	"script",
	"social",
	"ready",
	"published",
	"learned"
];
const ROLES = [
	"researcher",
	"trend-checker",
	"writer",
	"fact-checker",
	"reviewer",
	"recommender",
	"extractor",
	"reframer"
];
/**
* The scope of the one role that belongs to no stage: the extractor reads
* what a person said about a round (`bungo feel`) and proposes what it comes
* down to, field by field. Routing key: "feel.extractor" or "extractor".
*/
const FEEL_SCOPE = "feel";
const FEEL_ROLE = "extractor";
/**
* The other role of the feel scope: the reframer reads a person's words (a
* reaction, the goal, or a direction note) and proposes named terms for how
* they want the piece to feel (`bungo reframe`, D-27). Routing key:
* "feel.reframer" or "reframer", else the extractor's route.
*/
const REFRAME_ROLE = "reframer";
/**
* The kind of material that is a note of the person's about the piece, which
* the agent they talk to wrote down and attached (`--kind direction`).
* `bungo reframe --from direction` reads it.
*/
const DIRECTION_KIND = "direction";
/**
* The axes a skill can sit on.
*   route       how a kind of work is done
*   style       how the copy sounds: the voice
*   principles  what good copy is like for this project
*   persona     how an agent talks to the person about the work: its notes,
*               questions and read-backs. Never the copy itself. A project
*               composes one where it fits and leaves it out where it does
*               not; bungo has none of its own.
*/
const AXES = [
	"route",
	"style",
	"principles",
	"persona"
];
/**
* Optional modules. Each is off unless the project's rules layers switch it
* on, for the whole project, for a genre or for one story.
*   research    topic research before anything is written
*   outline     an outline before the copy
*   fact_check  a fact check of what was written
*   fill        an agent fetches the original sources for what the brief found
*               named and not explained, and the material check is made again
*/
const MODULES = [
	"research",
	"outline",
	"fact_check",
	"fill",
	"rewrite"
];
function isModule(value) {
	return MODULES.includes(value);
}
/**
* The kind of material bungo attaches itself: passages an agent fetched from
* the original sources for the gaps a brief found. The word is bungo's own;
* a person's material is never given it.
*/
const FETCHED_KIND = "fetched";
/**
* The kind of material that is an earlier version of the piece itself: a
* draft written before, by anyone. It is not a source of truth about the
* subject and not a template: the writer is told not to copy its wording or
* its structure and to follow the goal and the direction instead, the brief
* may not cite it as evidence, and the reviewer is told what it is. A person
* attaches it with `--kind prior-draft` (docs/design/bungo-design.md D-16).
*/
const PRIOR_DRAFT_KIND = "prior-draft";
/**
* The kind of material that is the version of the piece the person wants
* rewritten: the writer starts from it and revises it, keeping every passage
* the person did not ask to change; what to change comes from the goal, the
* person's words and the direction. It is the piece's starting text, not
* evidence about the subject: the brief may not cite it. A story has at most
* one, and never together with a prior draft, which means the opposite.
* A person attaches it with `--kind base-draft`
* (docs/design/bungo-design.md D-24).
*/
const BASE_DRAFT_KIND = "base-draft";
/** The two kinds that mark a version of the piece itself, not material about the subject. */
function isDraftKind(kind) {
	return kind === "prior-draft" || kind === "base-draft";
}
/**
* What is wrong with the draft kinds of a story's material, or null:
*   base_draft_twice   more than one file is the base draft
*   draft_kinds_mixed  a base draft and a prior draft together: one says
*                      start from it and keep it, the other says do not copy it
* Each problem names the files it is about.
*/
function draftKindProblem(material) {
	const base = material.filter((m) => m.kind === BASE_DRAFT_KIND).map((m) => m.name);
	const prior = material.filter((m) => m.kind === PRIOR_DRAFT_KIND).map((m) => m.name);
	if (base.length > 1) return {
		code: "base_draft_twice",
		base,
		prior
	};
	if (base.length > 0 && prior.length > 0) return {
		code: "draft_kinds_mixed",
		base,
		prior
	};
	return null;
}
/**
* A file name or a kind that looks like a draft of the piece: it holds the
* word "draft" in any case ("drafts", "About-Draft"), or "草稿", the same word
* in Chinese. A version mark alone ("v2") is not a draft: a review or notes
* can carry one too. Used only to warn when such a file is attached under
* another kind; nothing is refused for it.
*/
function looksLikeDraft(text) {
	return /draft|草稿/i.test(text);
}
/** Every module off: what a project gets when its layers say nothing. */
function modulesOff() {
	return {
		research: false,
		outline: false,
		fact_check: false,
		fill: false,
		rewrite: false
	};
}
/** Gate ids that live in core. Configuration can add gates, never remove these. */
const CORE_GATE_INDEPENDENT_REVIEW = "independent-review";
const GATE_GOAL_CONFIRMED = "goal-confirmed";
const GATE_RECOMMENDATION_CONFIRMED = "recommendation-confirmed";
const GOAL_QUESTIONS = [
	"audience",
	"desired_action",
	"takeaway"
];
const GOAL_QUESTION_TEXT = {
	audience: "Who is this piece for?",
	desired_action: "What do you want them to do after seeing it?",
	takeaway: "What should they take away from it?"
};
const RESULT_FILE = "result.json";
function content(id, task, file, extra = {}) {
	return {
		id,
		kind: "content",
		task,
		needs: [],
		needsAdopted: [],
		reviews: [],
		contract: "generic",
		required: [file],
		optional: ["notes.md"],
		...extra
	};
}
function review(id, task, reviews) {
	return {
		id,
		kind: "review",
		task,
		needs: reviews,
		needsAdopted: [],
		reviews,
		contract: "review",
		required: ["review.json"],
		optional: ["notes.md"]
	};
}
function approval(id, question) {
	return {
		id,
		kind: "approval",
		questions: [question]
	};
}
const REVIEW_TASK = "Review the material in your inputs as a reader who has not seen how it was written. You run in your own context and you are never the author of what you review. Report findings; do not edit the material.";
const STAGE_MODEL = [
	{
		id: "topic",
		before: [],
		roles: [
			content("researcher", "Research the topic: claims, sources, quotes, limits and counter-evidence that can be checked.", "research.json", { contract: "research" }),
			content("trend-checker", "Check whether the topic is spreading now and record the searches and evidence behind the answer.", "trend-check.json", { needs: ["researcher"] }),
			review("reviewer", REVIEW_TASK, ["researcher", "trend-checker"])
		],
		after: [approval("topic-go", "Do you give this topic a GO? Answer in your own words.")],
		supported: true
	},
	{
		id: "outline",
		before: [],
		roles: [content("writer", "Write the angle and a descriptive outline from the adopted research.", "draft.json", { contract: "draft" }), review("reviewer", REVIEW_TASK, ["writer"])],
		after: [approval("outline-approved", "Do you approve this outline and stance? Answer in your own words.")],
		supported: true
	},
	{
		id: "copy",
		before: [{
			id: GATE_GOAL_CONFIRMED,
			kind: "goal",
			questions: [...GOAL_QUESTIONS]
		}],
		roles: [
			content("researcher", "Research the best writing direction for the confirmed goal: real examples, data and sources. Say so plainly when there is no data.", "research.json", { contract: "research" }),
			content("writer", "Draft the copy for the confirmed goal, using the research. Every piece is decided from the goal; there are no fixed copy or hook types. Do not ask the person how to write it: list open writing questions in the draft so they can be answered with a researched recommendation.", "draft.json", {
				contract: "draft",
				needs: ["researcher"]
			}),
			review("reviewer", REVIEW_TASK, ["researcher", "writer"]),
			{
				id: "recommender",
				kind: "synthesis",
				task: "From the reviewed research and draft, write one default recommendation per open writing question, with the reason, the sources and one or two alternatives. The person only confirms or tweaks.",
				needs: [],
				needsAdopted: ["researcher", "writer"],
				reviews: [],
				contract: "recommendations",
				required: ["recommendations.json"],
				optional: ["notes.md"]
			}
		],
		after: [approval(GATE_RECOMMENDATION_CONFIRMED, "Confirm the recommended copy, or say what to change. Answer in your own words.")],
		supported: true,
		scored: true
	},
	{
		id: "script",
		before: [],
		roles: [
			content("writer", "Write the script from the adopted copy and outline.", "draft.json", { contract: "draft" }),
			review("fact-checker", "Check every factual sentence against the adopted research. You run in your own context and you are never the author. Report findings; do not edit.", ["writer"]),
			review("reviewer", REVIEW_TASK, ["writer"])
		],
		after: [],
		supported: true
	},
	{
		id: "social",
		before: [],
		roles: [content("writer", "Write the social posts from the adopted copy and script.", "draft.json", { contract: "draft" }), review("reviewer", REVIEW_TASK, ["writer"])],
		after: [],
		supported: true
	},
	{
		id: "ready",
		before: [],
		roles: [],
		after: [approval("publish-approved", "Do you approve publishing exactly this package? Answer in your own words.")],
		supported: true
	},
	{
		id: "published",
		before: [],
		roles: [],
		after: [],
		supported: false
	},
	{
		id: "learned",
		before: [],
		roles: [],
		after: [],
		supported: false
	}
];
/**
* The stage model with the project's module switches applied. The topic
* stage runs only with `research` on, the outline stage only with `outline`
* on, and the script stage's fact-checker only with `fact_check` on.
* Independent review is not a module: every stage that still has a content
* role keeps its reviewer.
*/
function applyModules(model, modules) {
	return model.map((stage) => {
		if (stage.id === "topic" && !modules.research) return {
			...stage,
			off: true
		};
		if (stage.id === "outline" && !modules.outline) return {
			...stage,
			off: true
		};
		if (!modules.fact_check && stage.roles.some((r) => r.id === "fact-checker")) return {
			...stage,
			roles: stage.roles.filter((r) => r.id !== "fact-checker")
		};
		return stage;
	});
}
function isStage(value) {
	return STAGES.includes(value);
}
function isRole(value) {
	return ROLES.includes(value);
}
function isAxis(value) {
	return AXES.includes(value);
}
function stageDef(stage, model = STAGE_MODEL) {
	const def = model.find((s) => s.id === stage);
	if (!def) throw configError("unknown_stage", `Unknown stage "${stage}".`);
	return def;
}
function roleDef(stage, role, model = STAGE_MODEL) {
	const def = stageDef(stage, model).roles.find((r) => r.id === role);
	if (!def) throw configError("unknown_role", `Stage "${stage}" has no role "${role}". Roles: ${stageDef(stage, model).roles.map((r) => r.id).join(", ") || "none"}.`);
	return def;
}
/**
* True for a review role that scores a draft against the project's scoring
* standard: a review role of a scored stage that reviews a draft.
*/
function scoresDrafts(stage, role) {
	return stage.scored === true && role.kind === "review" && role.reviews.some((id) => stage.roles.find((r) => r.id === id)?.contract === "draft");
}
/** Review roles that review `role` in this stage. */
function reviewersOf(stage, role) {
	return stage.roles.filter((r) => r.kind === "review" && r.reviews.includes(role));
}
/**
* Structural rules no configuration can relax. A model that breaks one of
* these is rejected before anything is derived from it.
*/
function modelProblems(model) {
	const problems = [];
	for (const stage of model) {
		const ids = stage.roles.map((r) => r.id);
		if (new Set(ids).size !== ids.length) problems.push(`${stage.id}: duplicate role ids`);
		if (stage.scored === true && !stage.roles.some((r) => scoresDrafts(stage, r))) problems.push(`${stage.id}: a scored stage needs a review role that reviews a draft`);
		if (stage.scored === true && stage.after.length === 0) problems.push(`${stage.id}: a scored stage needs a human gate after it`);
		for (const role of stage.roles) {
			if (role.kind === "content" && reviewersOf(stage, role.id).length === 0) problems.push(`${stage.id}.${role.id}: content role has no independent reviewer`);
			if (role.kind === "review") {
				if (role.reviews.length === 0) problems.push(`${stage.id}.${role.id}: review role reviews nothing`);
				if (role.reviews.includes(role.id)) problems.push(`${stage.id}.${role.id}: a role cannot review itself`);
			}
			if (role.kind === "synthesis" && stage.after.length === 0) problems.push(`${stage.id}.${role.id}: synthesis role needs a human gate after it`);
			for (const other of [
				...role.needs,
				...role.needsAdopted,
				...role.reviews
			]) {
				const at = ids.indexOf(other);
				if (at === -1) problems.push(`${stage.id}.${role.id}: refers to unknown role "${other}"`);
				else if (at >= ids.indexOf(role.id)) problems.push(`${stage.id}.${role.id}: "${other}" must come earlier`);
			}
		}
	}
	return problems;
}
function assertModel(model = STAGE_MODEL) {
	const problems = modelProblems(model);
	if (problems.length > 0) throw configError("invalid_stage_model", problems.join("; "), problems);
}
// src/core/echo.ts
const NOTHING = {
	problem: null,
	note: null
};
const HEX = /^[0-9a-f]+$/;
/** Edits a copy of a random hex value may be away from it and still be read as a slip. */
function slipDistance(length) {
	return Math.floor(length / 8);
}
/** Levenshtein distance, stopping early once it is past `limit`. */
function editDistance(a, b, limit = Number.POSITIVE_INFINITY) {
	if (Math.abs(a.length - b.length) > limit) return limit + 1;
	let previous = Array.from({ length: b.length + 1 }, (_unused, j) => j);
	for (let i = 1; i <= a.length; i++) {
		const current = [i];
		let best = i;
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			const value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
			current.push(value);
			if (value < best) best = value;
		}
		if (best > limit) return limit + 1;
		previous = current;
	}
	return previous[b.length];
}
/**
* Check one value an agent repeated against the host's own. `field` names it
* in the message; `other` says what a different value would belong to.
*/
function checkEcho(field, value, expected, kind, other) {
	if (value === void 0 || value === null) return NOTHING;
	if (value === expected) return NOTHING;
	const given = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
	const want = String(expected);
	if (given === want) return NOTHING;
	if (kind === "id") return {
		problem: `${field} is ${JSON.stringify(value)}, but the host dispatched ${JSON.stringify(expected)}: the file belongs to ${other}. Leave it out: the host knows it`,
		note: null
	};
	const lower = given.toLowerCase();
	if (typeof value !== "string" || !HEX.test(lower) || lower.length < want.length / 2) return {
		problem: null,
		note: `${field} ${JSON.stringify(value)} names no digest; ignored, the host binds the file itself`
	};
	const limit = slipDistance(want.length);
	if (editDistance(lower, want, limit) <= limit) return {
		problem: null,
		note: `${field} ${JSON.stringify(value)} is a slip in copying ${want}; ignored, the host binds the file itself`
	};
	return {
		problem: `${field} is ${JSON.stringify(value)}, but the host dispatched ${want}: the file belongs to ${other}. Leave it out: the host knows it`,
		note: null
	};
}
/** Only the problem of `checkEcho`, as a list. */
function echoProblems(field, value, expected, kind, other) {
	const check = checkEcho(field, value, expected, kind, other);
	return check.problem !== null ? [check.problem] : [];
}
/**
* A file's `schema` may be left out: the host knows which file it asked for.
* One that names another schema is a file of another kind.
*/
function schemaProblems(raw, expected) {
	const value = raw["schema"];
	if (value === void 0 || value === null || value === expected) return [];
	return [`schema must be "${expected}" when it is given (it may be left out)`];
}
// src/core/contracts.ts
/**
* What a worker hands back, and how the host decides whether to believe it.
* Everything a worker writes is untrusted input. Nothing here reads files;
* the host passes in what it found.
*/
function attemptId(identity) {
	return `${identity.run_id}.r${identity.round}.a${identity.attempt}`;
}
const DEFAULT_CANDIDATE_LIMITS = {
	maxFileBytes: 5242880,
	maxFiles: 64
};
const ITEM_ID = new RegExp(`^[a-z0-9][a-z0-9-]{0,23}$`);
/**
* A text over its limit, said so that the next attempt can act on it: the
* field, how long it is, and the limit. Lengths are counted as the host
* counts them (JavaScript string length), so the number is the one checked.
*/
function tooLong(at, length, max, why) {
	return `${at} is ${length} characters long; the limit is ${max}${why !== void 0 ? ` (${why})` : ""}`;
}
function isRecord$9(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function unsafePath(path) {
	if (path === "" || path.includes("\0")) return "empty or contains NUL";
	if (path.includes("\\")) return "contains a backslash";
	if (path.startsWith("/") || /^[a-zA-Z]:/.test(path)) return "is absolute";
	const normal = posix.normalize(path);
	if (normal === ".." || normal.startsWith("../")) return "escapes the candidate dir";
	if (normal !== path) return "is not in normal form";
	return null;
}
/**
* Check the listing of a candidate dir before anything in it is read as
* content: no links, no special files, no path tricks, no unexpected files.
*/
function verifyCandidate(entries, rules) {
	const problems = [];
	const allowed = /* @__PURE__ */ new Set([
		RESULT_FILE,
		...rules.required,
		...rules.optional
	]);
	const files = entries.filter((e) => e.type !== "dir");
	if (files.length > rules.maxFiles) problems.push(`too many files (${files.length} > ${rules.maxFiles})`);
	for (const entry of entries) {
		const bad = unsafePath(entry.path);
		if (bad) {
			problems.push(`path "${entry.path}" ${bad}`);
			continue;
		}
		if (entry.type === "symlink") problems.push(`"${entry.path}" is a symlink`);
		else if (entry.type === "other") problems.push(`"${entry.path}" is not a regular file`);
		else if (entry.type === "dir") problems.push(`unexpected directory "${entry.path}"`);
		else {
			if (entry.nlink > 1) problems.push(`"${entry.path}" has more than one hard link`);
			if (entry.size > rules.maxFileBytes) problems.push(`"${entry.path}" is larger than ${rules.maxFileBytes} bytes`);
			if (!allowed.has(entry.path)) problems.push(`unexpected file "${entry.path}"`);
		}
	}
	const present = new Set(files.filter((e) => e.type === "file").map((e) => e.path));
	for (const path of [RESULT_FILE, ...rules.required]) if (!present.has(path)) problems.push(`missing required file "${path}"`);
	return problems;
}
/** Digest of the candidate, over the files the host hashed itself. result.json is not part of it. */
function candidateDigest(entries) {
	return treeDigest(entries.filter((e) => e.type === "file" && e.path !== "result.json" && e.sha256 !== void 0).map((e) => ({
		path: e.path,
		size: e.size,
		sha256: e.sha256
	})));
}
/**
* Read a worker's result.json. The host has already bound the candidate dir
* to this attempt, so identity fields are not needed. When a result still
* repeats them, one that names another run, round, attempt or package is
* refused, and a digest or nonce copied with a slip is ignored with a note.
*/
function checkResult(raw, expected, present) {
	if (!isRecord$9(raw)) return {
		problems: ["result.json is not a JSON object"],
		notes: []
	};
	const problems = [...schemaProblems(raw, "bungo-worker-result/v1")];
	const notes = [];
	for (const [key, kind, other] of [
		[
			"run_id",
			"id",
			"another run"
		],
		[
			"round",
			"id",
			"another round"
		],
		[
			"attempt",
			"id",
			"another attempt"
		],
		[
			"nonce",
			"digest",
			"another attempt"
		],
		[
			"package_sha256",
			"digest",
			"another package"
		]
	]) {
		const check = checkEcho(key, raw[key], expected[key], kind, other);
		if (check.problem !== null) problems.push(check.problem);
		if (check.note !== null) notes.push(check.note);
	}
	if (raw["outcome"] !== "done" && raw["outcome"] !== "blocked" && raw["outcome"] !== "error") problems.push("outcome must be done, blocked or error");
	const artifacts = raw["artifacts"];
	if (artifacts !== void 0 && artifacts !== null && !Array.isArray(artifacts)) problems.push("artifacts must be a list when it is given (it may be left out)");
	else for (const item of Array.isArray(artifacts) ? artifacts : []) {
		const path = isRecord$9(item) ? item["path"] : void 0;
		if (typeof path !== "string") problems.push("each artifact needs a path");
		else if (unsafePath(path)) problems.push(`artifact path "${path}" ${unsafePath(path)}`);
		else if (!present.includes(path)) problems.push(`artifact "${path}" is not in the candidate dir`);
	}
	return {
		problems,
		notes
	};
}
/** Field names from the abolished fixed copy/hook type vocabularies. */
const ABOLISHED_KEYS = [
	"hook_type",
	"hook_types",
	"copy_type",
	"title_template",
	"hook_template"
];
/** Find abolished fixed-type fields anywhere in a value. */
function abolishedKeys(value, at = "$") {
	if (Array.isArray(value)) return value.flatMap((item, i) => abolishedKeys(item, `${at}[${i}]`));
	if (!isRecord$9(value)) return [];
	const out = [];
	for (const [key, inner] of Object.entries(value)) {
		if (ABOLISHED_KEYS.includes(key)) out.push(`${at}.${key}`);
		out.push(...abolishedKeys(inner, `${at}.${key}`));
	}
	return out;
}
/**
* `goal_ref` may be left out: the host knows the goal it gave. One that names
* another goal says the file was written for another piece.
*/
function goalRefProblems(raw, goalId) {
	if (goalId === null) return [];
	return echoProblems("goal_ref", raw["goal_ref"], goalId, "id", "another goal");
}
function nonEmpty$8(value) {
	return typeof value === "string" && value.trim() !== "";
}
/**
* What a review entry repeats about the work it reviewed. The host handed the
* reviewer exactly these targets and binds the review to them itself, so an
* entry needs no attempt id or tree digest; one that names another attempt or
* another tree is refused, and a slip in copying the digest is ignored.
*/
function reviewedEchoProblems(entry, target) {
	return [...echoProblems(`the review of "${target.role}": attempt_id`, entry["attempt_id"], target.attempt_id, "id", "a different attempt than the one it was given"), ...echoProblems(`the review of "${target.role}": tree_sha256`, entry["tree_sha256"], target.tree_sha256, "digest", "a different candidate than the one it was given")];
}
/**
* A review counts only for the exact bytes the host gave it: the host binds
* it to its targets. `reviewed` is optional; an entry names a target by role
* only to give it a verdict of its own.
*/
function validateReview(raw, targets) {
	if (!isRecord$9(raw)) return ["review.json is not a JSON object"];
	const problems = [...schemaProblems(raw, "bungo-review/v1")];
	if (raw["verdict"] !== "pass" && raw["verdict"] !== "fail") problems.push("verdict must be pass or fail");
	if (raw["reviewed"] !== void 0 && raw["reviewed"] !== null && !Array.isArray(raw["reviewed"])) problems.push("reviewed must be a list when it is given (it may be left out)");
	const reviewed = Array.isArray(raw["reviewed"]) ? raw["reviewed"] : [];
	const own = [];
	for (const target of targets) {
		const hit = reviewed.find((r) => isRecord$9(r) && r["role"] === target.role);
		if (!isRecord$9(hit)) own.push(void 0);
		else {
			problems.push(...reviewedEchoProblems(hit, target));
			const verdict = hit["verdict"];
			if (verdict !== void 0 && verdict !== "pass" && verdict !== "fail") problems.push(`the verdict on "${target.role}" must be pass or fail`);
			else if (verdict === "fail" && raw["verdict"] === "pass") problems.push(`the review says pass but fails "${target.role}"`);
			own.push(verdict);
		}
	}
	if (raw["verdict"] === "fail" && own.length === targets.length && own.length > 0 && own.every((v) => v === "pass")) problems.push("the review says fail but passes everything it reviewed");
	const findings = raw["findings"];
	if (!Array.isArray(findings)) problems.push("findings must be a list");
	else if (raw["verdict"] === "fail" && findings.length === 0) problems.push("a failing review needs at least one finding");
	const cards = raw["cards"];
	if (cards !== void 0 && !Array.isArray(cards)) problems.push("cards must be a list");
	for (const [i, card] of (Array.isArray(cards) ? cards : []).entries()) if (!isRecord$9(card) || !nonEmpty$8(card["rewrite"])) problems.push(`cards[${i}] needs a rewrite`);
	else if (!nonEmpty$8(card["serves_goal"])) problems.push(`cards[${i}] needs serves_goal: say which confirmed goal the rewrite serves`);
	for (const where of abolishedKeys(raw)) problems.push(`${where}: fixed copy and hook types are abolished`);
	return problems;
}
/**
* What a validated review says about each thing it reviewed: the entry's own
* verdict when it gives one, else the review's verdict.
*/
function statedTargetVerdicts(raw, targets) {
	const doc = isRecord$9(raw) ? raw : {};
	const overall = doc["verdict"] === "pass" ? "pass" : "fail";
	const reviewed = Array.isArray(doc["reviewed"]) ? doc["reviewed"] : [];
	const out = {};
	for (const target of targets) {
		const hit = reviewed.find((r) => isRecord$9(r) && r["role"] === target.role);
		const own = isRecord$9(hit) ? hit["verdict"] : void 0;
		out[target.role] = own === "pass" || own === "fail" ? own : overall;
	}
	return out;
}
/**
* A recommendation answers a "how should this be written" question so the
* person does not have to: one default with its reason and sources, plus one
* or two alternatives.
*/
function validateRecommendations(raw, goalId) {
	if (!isRecord$9(raw)) return ["recommendations.json is not a JSON object"];
	const problems = [];
	problems.push(...schemaProblems(raw, "bungo-recommendations/v1"));
	problems.push(...goalRefProblems(raw, goalId));
	const items = raw["items"];
	if (!Array.isArray(items) || items.length === 0) problems.push("items must be a non-empty list");
	for (const [i, item] of (Array.isArray(items) ? items : []).entries()) {
		const at = `items[${i}]`;
		if (!isRecord$9(item)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		if (!nonEmpty$8(item["question"])) problems.push(`${at} needs the question it answers`);
		if (!nonEmpty$8(item["serves_goal"])) problems.push(`${at} needs serves_goal`);
		const def = item["default"];
		if (!isRecord$9(def) || !nonEmpty$8(def["text"]) || !nonEmpty$8(def["rationale"])) problems.push(`${at}.default needs text and rationale`);
		const sources = item["sources"];
		if (!(Array.isArray(sources) && sources.length > 0 && sources.every((s) => isRecord$9(s) && nonEmpty$8(s["ref"]))) && !nonEmpty$8(item["no_data_reason"])) problems.push(`${at} needs sources, or no_data_reason saying plainly that there is no data`);
		const alternatives = item["alternatives"];
		if (!Array.isArray(alternatives) || alternatives.length < 1 || alternatives.length > 2) problems.push(`${at} needs one or two alternatives`);
		else if (!alternatives.every((a) => isRecord$9(a) && nonEmpty$8(a["text"]) && nonEmpty$8(a["rationale"]))) problems.push(`${at}.alternatives each need text and rationale`);
	}
	for (const where of abolishedKeys(raw)) problems.push(`${where}: fixed copy and hook types are abolished`);
	return problems;
}
function validateResearch(raw) {
	if (!isRecord$9(raw)) return ["research.json is not a JSON object"];
	const problems = [];
	problems.push(...schemaProblems(raw, "bungo-research/v1"));
	const findings = raw["findings"];
	if (!Array.isArray(findings)) problems.push("findings must be a list");
	for (const [i, finding] of (Array.isArray(findings) ? findings : []).entries()) if (!isRecord$9(finding) || !nonEmpty$8(finding["claim"])) problems.push(`findings[${i}] needs a claim`);
	else if (!Array.isArray(finding["sources"])) problems.push(`findings[${i}] needs a sources list (empty when there is none)`);
	return [...problems, ...abolishedKeys(raw).map((w) => `${w}: fixed copy and hook types are abolished`)];
}
function validateDraft(raw, goalId) {
	if (!isRecord$9(raw)) return ["draft.json is not a JSON object"];
	const problems = [];
	problems.push(...schemaProblems(raw, "bungo-draft/v1"));
	problems.push(...goalRefProblems(raw, goalId));
	if (!Array.isArray(raw["pieces"]) || raw["pieces"].length === 0) problems.push("pieces must be a non-empty list");
	return [...problems, ...abolishedKeys(raw).map((w) => `${w}: fixed copy and hook types are abolished`)];
}
/** Validate the main output file of a role against its contract. */
function validateContract(contract, raw, context) {
	switch (contract) {
		case "research": return validateResearch(raw);
		case "draft": return validateDraft(raw, context.goalId);
		case "review": return validateReview(raw, context.reviewTargets);
		case "recommendations": return validateRecommendations(raw, context.goalId);
		case "generic": return isRecord$9(raw) ? abolishedKeys(raw).map((w) => `${w}: fixed copy and hook types are abolished`) : ["output is not a JSON object"];
	}
}
/**
* Decide what to do at collect time. The result file for this exact attempt
* is the completion signal, so agents that report no status still complete.
* A terminal saying "done" is never enough on its own.
*/
function judgeCompletion(resultPresent, terminal) {
	if (resultPresent) return terminal !== null && terminal.state === "live" && terminal.status === "working" ? "running" : "collect";
	if (terminal !== null && terminal.state !== "live") return "ended_without_result";
	return "running";
}
// src/core/next.ts
/**
* Next-step derivation, staleness and adoption gates.
*
* State comes from two places only: the story's ledger records (written by the
* host) and the host's own run states. A stage label is never trusted on its
* own: every earlier stage is re-evaluated, so asking for a later stage cannot
* skip an earlier gate.
*/
/** True for a record that holds a person's own words, typed or relayed. A replay is not one. */
function fromPerson(source) {
	return source?.kind === "human" || source?.kind === "relayed";
}
/** The latest goal a person gave for this story at this stage, or null. */
function latestGoal(records, stage) {
	let found = null;
	for (const record of records) if (record.type === "goal" && record.stage === stage && fromPerson(record.source)) found = record;
	return found;
}
/**
* What an answer left out falls back to: this story's earlier answer for the
* stage when it has one, else the project's default goal. A story that
* answered a question keeps that answer until the person gives another; only
* a question this story never answered takes the project's default.
*/
function goalFallbacks(earlier, projectDefault) {
	const out = {};
	for (const question of GOAL_QUESTIONS) {
		const own = earlier?.answers[question];
		const fallback = projectDefault?.[question];
		if (own !== void 0) out[question] = {
			value: own,
			from: "story"
		};
		else if (fallback !== void 0) out[question] = {
			value: fallback,
			from: "project-default"
		};
	}
	return out;
}
const IN_FLIGHT = [
	"prepared",
	"dispatched",
	"delivery_uncertain"
];
const MISSING = "missing";
function createEvaluator(ctx) {
	const model = ctx.model ?? STAGE_MODEL;
	const maxRounds = ctx.maxRounds ?? null;
	const story = ctx.story;
	const def = (stage) => model.find((s) => s.id === stage);
	const inputsMemo = /* @__PURE__ */ new Map();
	const sealMemo = /* @__PURE__ */ new Map();
	const runsOf = (stage, role) => ctx.runs.filter((r) => r.story === story.id && r.stage === stage && r.role === role);
	const goalOf = (stage) => {
		const goals = story.records.filter((r) => r.type === "goal" && r.stage === stage && fromPerson(r.source));
		return goals[goals.length - 1] ?? null;
	};
	function expectedInputs(stage, role) {
		const key = `${stage}/${role}`;
		const memo = inputsMemo.get(key);
		if (memo) return memo;
		const stageD = def(stage);
		const roleD = stageD.roles.find((r) => r.id === role);
		const items = { composition: ctx.compositionDigest(stage, role) };
		for (const earlier of STAGES.slice(0, STAGES.indexOf(stage))) items[`stage:${earlier}`] = seal(earlier);
		if (stageD.before.some((g) => g.kind === "goal")) {
			const goal = goalOf(stage);
			items["goal"] = goal ? digestJson({
				id: goal.id,
				answers: goal.answers
			}) : MISSING;
		}
		if (stageD.scored === true) items["standard"] = ctx.standardDigest ?? MISSING;
		for (const need of roleD.needs) items[`need:${need}`] = candidateOf(stage, need)?.tree_sha256 ?? MISSING;
		for (const need of roleD.needsAdopted) items[`adopted:${need}`] = validAdoption(stage, need)?.tree_sha256 ?? MISSING;
		const out = {
			items,
			sha256: digestJson(items)
		};
		inputsMemo.set(key, out);
		return out;
	}
	function validAdoption(stage, role) {
		const expected = expectedInputs(stage, role).sha256;
		const adoptions = story.records.filter((r) => r.type === "adoption" && r.stage === stage && r.role === role);
		const last = adoptions[adoptions.length - 1];
		return last && last.inputs_sha256 === expected ? last : null;
	}
	function heldRun(stage, role) {
		const expected = expectedInputs(stage, role).sha256;
		const held = runsOf(stage, role).filter((r) => r.state === "held" && r.tree_sha256 !== void 0);
		const last = held[held.length - 1];
		return last && last.inputs_sha256 === expected ? last : null;
	}
	/** What a role currently offers: its valid adoption, else its latest valid held run. */
	function candidateOf(stage, role) {
		const adoption = validAdoption(stage, role);
		if (adoption) return {
			role,
			run_id: adoption.run_id,
			attempt_id: adoption.attempt_id,
			tree_sha256: adoption.tree_sha256,
			from: "adopted"
		};
		const run = heldRun(stage, role);
		if (!run) return null;
		return {
			role,
			run_id: run.run_id,
			attempt_id: attemptId(run),
			tree_sha256: run.tree_sha256,
			from: "held"
		};
	}
	/** Latest review by `reviewer` that names exactly these candidates. */
	function reviewOf(stage, reviewer, targets) {
		const reviews = story.records.filter((r) => r.type === "review" && r.stage === stage && r.reviewer_role === reviewer && targets.every((t) => r.targets.some((x) => x.role === t.role && x.attempt_id === t.attempt_id && x.tree_sha256 === t.tree_sha256)));
		return reviews[reviews.length - 1] ?? null;
	}
	/** A review of one candidate counts only when it comes from a different run. */
	function reviewOfOne(stage, reviewer, target) {
		const review = reviewOf(stage, reviewer, [target]);
		if (!review) return null;
		if (review.reviewer_run_id === target.run_id || review.reviewer_attempt_id === target.attempt_id) return null;
		return review;
	}
	/** What a review says about one of its targets: the target's own verdict, else the review's. */
	function verdictOn(review, target) {
		return review.targets.find((t) => t.role === target.role && t.attempt_id === target.attempt_id && t.tree_sha256 === target.tree_sha256)?.verdict ?? review.verdict;
	}
	/** Reviews in this stage that failed `role`, oldest first. */
	function failedReviews(stage, role) {
		return story.records.filter((r) => r.type === "review" && r.stage === stage && r.targets.some((t) => t.role === role && (t.verdict ?? r.verdict) === "fail"));
	}
	/**
	* The review a rewrite answers: the latest review of `role` in this stage,
	* when it failed that role. Null once a later review passed it.
	*/
	function lastFailedReview(stage, role) {
		const reviews = story.records.filter((r) => r.type === "review" && r.stage === stage && r.targets.some((t) => t.role === role));
		const last = reviews[reviews.length - 1];
		const target = last?.targets.findLast((t) => t.role === role);
		return last && target && (target.verdict ?? last.verdict) === "fail" ? last : null;
	}
	function reviewTargets(stage, reviewer) {
		const roleD = def(stage).roles.find((r) => r.id === reviewer);
		const out = [];
		for (const target of roleD.reviews) {
			const candidate = candidateOf(stage, target);
			if (!candidate) return null;
			out.push(candidate);
		}
		return out;
	}
	/** Seal of everything a stage settled. Later stages and approvals bind to it. */
	function seal(stage) {
		const memo = sealMemo.get(stage);
		if (memo) return memo;
		const stageD = def(stage);
		const at = STAGES.indexOf(stage);
		const roles = {};
		for (const role of stageD.roles) {
			if (role.kind === "review") continue;
			roles[role.id] = validAdoption(stage, role.id)?.tree_sha256 ?? null;
		}
		const goal = stageD.before.some((g) => g.kind === "goal") ? goalOf(stage) : null;
		const previous = STAGES[at - 1];
		const out = digestJson({
			stage,
			upstream: previous !== void 0 ? seal(previous) : null,
			roles,
			goal: goal ? digestJson({
				id: goal.id,
				answers: goal.answers
			}) : null
		});
		sealMemo.set(stage, out);
		return out;
	}
	function approvalOf(stage, gate) {
		const bound = seal(stage);
		const approvals = story.records.filter((r) => r.type === "approval" && r.stage === stage && r.gate === gate && fromPerson(r.source) && r.bound_sha256 === bound);
		return approvals[approvals.length - 1] ?? null;
	}
	function dispatchStep(stage, role, reason) {
		const runs = runsOf(stage, role);
		const round = runs.filter((r) => r.state === "held" || r.state === "adopted").length + 1;
		const failedHere = runs.filter((r) => r.round === round && (r.state === "failed" || r.state === "invalid")).length;
		if (failedHere >= 2) return {
			kind: "blocked",
			stage,
			role,
			reason: `${failedHere} attempts of round ${round} failed (cap 2). A person has to look before another attempt.`
		};
		return {
			kind: "dispatch",
			stage,
			role,
			round,
			attempt: failedHere + 1,
			reason: failedHere > 0 ? "retry_after_failure" : reason,
			command: `bungo run ${stage} --story ${story.id} --role ${role}`
		};
	}
	function humanStep(stage, gate) {
		if (gate.kind === "goal") return {
			kind: "human",
			stage,
			gate: gate.id,
			record: "goal",
			questions: gate.questions.map((q) => GOAL_QUESTION_TEXT[q] ?? q),
			command: `bungo goal --story ${story.id} --stage ${stage}`
		};
		return {
			kind: "human",
			stage,
			gate: gate.id,
			record: "approval",
			questions: gate.questions,
			command: `bungo approve --story ${story.id} --gate ${gate.id}`
		};
	}
	function evaluateStage(stage) {
		const stageD = def(stage);
		const roles = [];
		let step;
		const setStep = (next) => {
			step ??= next;
		};
		const gates = [];
		if (stageD.off === true) return {
			stage,
			complete: true,
			roles,
			gates
		};
		if (!stageD.supported) return {
			stage,
			complete: false,
			step: {
				kind: "unsupported",
				stage,
				reason: `bungo does not drive the "${stage}" stage yet.`
			},
			roles,
			gates
		};
		for (const gate of stageD.before) {
			const ok = gate.kind === "goal" ? goalOf(stage) !== null : approvalOf(stage, gate.id) !== null;
			gates.push({
				id: gate.id,
				source: "core",
				satisfied: ok
			});
			if (!ok) setStep(humanStep(stage, gate));
		}
		let reviewsHold = true;
		for (const role of stageD.roles) {
			const inFlight = runsOf(stage, role.id).find((r) => IN_FLIGHT.includes(r.state));
			const waitStep = (run) => ({
				kind: "wait",
				stage,
				role: role.id,
				run_id: run.run_id,
				state: run.state,
				command: `bungo collect --run ${run.run_id}`
			});
			if (role.kind === "review") {
				const targets = reviewTargets(stage, role.id);
				const review = targets ? reviewOf(stage, role.id, targets) : null;
				if (review && targets && targets.every((t) => reviewOfOne(stage, role.id, t) !== null)) {
					roles.push({
						role: role.id,
						status: "reviewed",
						detail: `verdict ${review.verdict}`
					});
					if (review.verdict !== "pass") reviewsHold = false;
					continue;
				}
				reviewsHold = false;
				if (inFlight) {
					roles.push({
						role: role.id,
						status: "in_flight",
						detail: inFlight.state
					});
					setStep(waitStep(inFlight));
					continue;
				}
				const held = heldRun(stage, role.id);
				if (held) {
					roles.push({
						role: role.id,
						status: "held",
						detail: "review collected, not yet recorded"
					});
					setStep({
						kind: "adopt",
						stage,
						role: role.id,
						run_id: held.run_id,
						command: `bungo adopt --run ${held.run_id} --expect ${story.revision}`
					});
					continue;
				}
				roles.push({
					role: role.id,
					status: "pending",
					detail: targets ? "ready to review" : "waiting for material"
				});
				if (targets) setStep(dispatchStep(stage, role.id, "first"));
				continue;
			}
			if (validAdoption(stage, role.id)) {
				roles.push({
					role: role.id,
					status: "adopted",
					detail: "adopted for the current inputs"
				});
				continue;
			}
			if (inFlight) {
				roles.push({
					role: role.id,
					status: "in_flight",
					detail: inFlight.state
				});
				setStep(waitStep(inFlight));
				continue;
			}
			const candidate = candidateOf(stage, role.id);
			const stale = story.records.some((r) => r.type === "adoption" && r.stage === stage && r.role === role.id);
			if (!candidate) {
				const blockedOn = [...role.needs.filter((n) => !candidateOf(stage, n)), ...role.needsAdopted.filter((n) => !validAdoption(stage, n))];
				roles.push({
					role: role.id,
					status: "pending",
					detail: blockedOn.length > 0 ? `waiting for ${blockedOn.join(", ")}` : "no valid candidate"
				});
				if (blockedOn.length === 0) setStep(dispatchStep(stage, role.id, stale || runsOf(stage, role.id).some((r) => r.state === "held") ? "inputs_changed" : "first"));
				continue;
			}
			const adoptStep = {
				kind: "adopt",
				stage,
				role: role.id,
				run_id: candidate.run_id,
				command: `bungo adopt --run ${candidate.run_id} --expect ${story.revision}`
			};
			if (role.kind === "synthesis") {
				roles.push({
					role: role.id,
					status: "held",
					detail: "validated, ready to adopt"
				});
				setStep(adoptStep);
				continue;
			}
			const reviews = reviewersOf(stageD, role.id).map((v) => {
				const review = reviewOfOne(stage, v.id, candidate);
				return review ? verdictOn(review, candidate) : null;
			});
			if (reviews.some((verdict) => verdict === "fail")) {
				const failures = failedReviews(stage, role.id);
				const failed = failures.length;
				const last = failures[failed - 1];
				roles.push({
					role: role.id,
					status: "pending",
					detail: "independent review failed; needs a revision"
				});
				if (maxRounds === null) setStep({
					kind: "blocked",
					stage,
					role: role.id,
					reason: "A review failed and the project sets no review-round cap, so bungo does not send the work back on its own. Set \"review_loop\": {\"max_rounds\": <n>} in a rules layer; bungo has no number of its own."
				});
				else if (failed >= maxRounds) setStep({
					kind: "blocked",
					stage,
					role: role.id,
					reason: `${failed} review round(s) failed, which is the project's cap (${maxRounds}). The work is not sent back again: it goes to a person as it is. Read the reviewer's notes in ${last?.evidence ?? "the review's evidence"} and decide how to continue.`,
					...last ? { handed_to_person: {
						failed_rounds: failed,
						max_rounds: maxRounds,
						review: last.id,
						notes: last.evidence
					} } : {}
				});
				else setStep(dispatchStep(stage, role.id, "revision_after_review"));
				continue;
			}
			if (reviews.every((verdict) => verdict === "pass")) {
				roles.push({
					role: role.id,
					status: "held",
					detail: "independent review passed, ready to adopt"
				});
				setStep(adoptStep);
				continue;
			}
			roles.push({
				role: role.id,
				status: "held",
				detail: "waiting for independent review"
			});
		}
		const rolesDone = stageD.roles.filter((r) => r.kind !== "review").every((r) => validAdoption(stage, r.id) !== null);
		if (stageD.roles.some((r) => r.kind === "content")) gates.push({
			id: CORE_GATE_INDEPENDENT_REVIEW,
			source: "core",
			satisfied: rolesDone && reviewsHold
		});
		const after = [...stageD.after.map((gate) => ({
			gate,
			source: "core"
		})), ...ctx.addedGates(stage).filter((id) => !stageD.after.some((g) => g.id === id)).map((id) => ({
			gate: {
				id,
				kind: "approval",
				questions: [`Gate "${id}" was added by the rules. Do you approve? Answer in your own words.`]
			},
			source: "config"
		}))];
		let afterDone = true;
		for (const { gate, source } of after) {
			const ok = rolesDone && approvalOf(stage, gate.id) !== null;
			gates.push({
				id: gate.id,
				source,
				satisfied: ok
			});
			if (!ok) {
				afterDone = false;
				if (rolesDone) setStep(humanStep(stage, gate));
			}
		}
		return {
			stage,
			complete: step === void 0 && rolesDone && afterDone,
			...step ? { step } : {},
			roles,
			gates
		};
	}
	function derive() {
		const stages = [];
		for (const stage of STAGES) {
			const status = evaluateStage(stage);
			stages.push(status);
			if (!status.complete) return {
				stage,
				step: status.step ?? {
					kind: "blocked",
					stage,
					reason: "No actionable step was found for this stage."
				},
				stages
			};
		}
		return {
			stage: null,
			step: { kind: "complete" },
			stages
		};
	}
	/** Re-derive, at adoption time, whether this held run may be adopted. Never trusts the packet. */
	function adoptionProblems(run) {
		const problems = [];
		const stageD = def(run.stage);
		const roleD = stageD.roles.find((r) => r.id === run.role);
		if (!roleD) return [`stage "${run.stage}" has no role "${run.role}"`];
		if (run.state !== "held" || run.tree_sha256 === void 0) problems.push(`run is "${run.state}", not held`);
		const expected = expectedInputs(run.stage, run.role);
		if (expected.sha256 !== run.inputs_sha256) problems.push("stale: the inputs this run was built from have changed");
		for (const [name, value] of Object.entries(expected.items)) if (value === MISSING) problems.push(`input "${name}" is missing`);
		for (const gate of stageD.before) if (!(gate.kind === "goal" ? goalOf(run.stage) !== null : approvalOf(run.stage, gate.id) !== null)) problems.push(`gate "${gate.id}" is not satisfied`);
		if (roleD.kind === "content" && run.tree_sha256 !== void 0) {
			const self = {
				role: run.role,
				run_id: run.run_id,
				attempt_id: attemptId(run),
				tree_sha256: run.tree_sha256,
				from: "held"
			};
			const reviewers = reviewersOf(stageD, run.role);
			if (reviewers.length === 0) problems.push(`${CORE_GATE_INDEPENDENT_REVIEW}: no reviewer role exists for "${run.role}"`);
			for (const reviewer of reviewers) {
				const review = reviewOfOne(run.stage, reviewer.id, self);
				if (!review) problems.push(`${CORE_GATE_INDEPENDENT_REVIEW}: no review by "${reviewer.id}" of exactly this candidate, from a separate run`);
				else if (verdictOn(review, self) !== "pass") problems.push(`${CORE_GATE_INDEPENDENT_REVIEW}: "${reviewer.id}" did not pass this candidate`);
			}
		}
		return problems;
	}
	return {
		derive,
		evaluateStage,
		expectedInputs,
		candidateOf,
		validAdoption,
		reviewTargets,
		goalOf,
		seal,
		adoptionProblems,
		failedReviews,
		lastFailedReview
	};
}
// src/core/feedback.ts
/**
* Structured feedback: what a person's reaction to a round comes down to.
*
* The person's words are kept exactly as they said them. An extractor, in its
* own run, then proposes what those words hold, in five fields:
*
*   material_reading  how the person reads the source material
*   rationale         why they decided what they decided
*   rhetoric          a rhetorical preference, and the condition it is tied to
*   own_version       the version they had in mind, in their own words
*   blind_spots       what they say they have not seen or do not know
*
* Every proposed entry points at the exact span of the person's words it
* comes from, and the host checks that the span is really there. A proposal
* is nothing until a person confirms, edits or deletes it at a terminal. The
* confirmed entries go into the next round: the writer answers each one, and
* the reviewer says for each whether the drafts did.
*/
const FEEDBACK_FIELDS = [
	"material_reading",
	"rationale",
	"rhetoric",
	"own_version",
	"blind_spots"
];
function isFeedbackField(value) {
	return FEEDBACK_FIELDS.includes(value);
}
/** What each field is, for the person at the terminal and for the agents. */
const FIELD_TEXT = {
	material_reading: {
		label: "how you read the material",
		means: "how the person understands the source material: what the piece's conflict or structure is, in their reading",
		next: "Build the piece on this reading of the material. Where you read the material differently, say so in one line; do not swap it for your own reading without saying."
	},
	rationale: {
		label: "why you decided it",
		means: "why they decided what they decided about the drafts",
		next: "Keep the reason, not only the outcome: a variant that gets the outcome another way has not answered it."
	},
	rhetoric: {
		label: "rhetoric you want, and what it is tied to",
		means: "a rhetorical preference, together with the condition the person ties it to",
		next: "Use the rhetoric only under its condition."
	},
	own_version: {
		label: "the version you had in mind",
		means: "the version the person had in mind: their own title or line, word for word",
		next: "This is the person's own line. Treat it as a real candidate: use it, or say in one line what you changed and why."
	},
	blind_spots: {
		label: "what you have not seen",
		means: "what the person says they have not seen or do not know, and which has to be filled in from the sources",
		next: "The person has not seen this. Fill it in from the material, not from your own guess, and do not ask them for it."
	}
};
function isRecord$8(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function nonEmpty$7(value) {
	return typeof value === "string" && value.trim() !== "";
}
/** A text without any whitespace, for comparing a quote with where it should come from. */
function tight(text) {
	return text.normalize("NFC").replace(/\s+/g, "");
}
/** True when the quote is in the text, word for word, however either is wrapped or spaced. */
function quotedIn(text, quote) {
	const needle = tight(quote);
	return needle !== "" && tight(text).includes(needle);
}
/**
* True when the quote is in a material file. Besides whitespace, the quote
* marks a markdown file puts in front of a quoted line are left out on both
* sides: they are markup, and a quote that runs over two such lines is still
* the words of the file.
*/
function quotedInMaterial(text, quote) {
	return quotedIn(unmarked(text), unmarked(quote));
}
/** A text without the quote marks a markdown file puts in front of a quoted line. */
function unmarked(value) {
	return value.replace(/^[ \t]*(?:>[ \t]?)+/gm, "");
}
/** How many characters of a cited quote are words of the file: no whitespace, no quote marks. */
function quoteLength(quote) {
	return tight(unmarked(quote)).length;
}
/**
* Where a quote sits in a text, compared without whitespace so a quote that
* was re-wrapped is still found. The result is the span in the text as it is,
* so what is kept is the person's own characters and never the quote as an
* agent retyped it. Null when it is not there.
*/
function findSpan(text, quote) {
	const at = [];
	let flat = "";
	for (let i = 0; i < text.length; i++) {
		const ch = text.charAt(i);
		if (/\s/.test(ch)) continue;
		at.push(i);
		flat += ch;
	}
	const needle = quote.replace(/\s+/g, "");
	if (needle === "") return null;
	const found = flat.indexOf(needle);
	if (found === -1) return null;
	const first = at[found];
	const last = at[found + needle.length - 1];
	return first === void 0 || last === void 0 ? null : {
		start: first,
		end: last + 1
	};
}
/** The feedback that counts for a reaction: the latest record about it, or null. */
function feedbackOf(story, reactionId) {
	const all = story.records.filter((r) => r.type === "feedback" && r.reaction === reactionId);
	return all[all.length - 1] ?? null;
}
/** True when a person confirmed what this reaction comes down to, at a terminal or through the agent they talk to. */
function feedbackConfirmed(record) {
	return record !== null && record.status === "confirmed" && fromPerson(record.source);
}
/** True when a person said at a terminal that the replayed words of this reaction are not theirs. */
function disowned(story, reactionId) {
	return feedbackOf(story, reactionId)?.status === "disowned";
}
/** Replayed reactions nobody has confirmed at a terminal yet, oldest first. */
function unconfirmedReplays(story) {
	return story.records.filter((r) => r.type === "reaction" && r.source.kind === "replay" && !feedbackConfirmed(feedbackOf(story, r.id)) && !disowned(story, r.id));
}
const EXTRACTION_SHAPE = "{\"entries\":[{\"field\":\"material_reading|rationale|own_version|blind_spots\",\"quote\":\"<the exact span of the person's words this comes from, copied character for character>\",\"text\":\"<what it says, in one or two plain sentences, in the person's language; for own_version: their line itself, word for word>\"},{\"field\":\"rhetoric\",\"quote\":\"<the exact span>\",\"text\":\"<the preference>\",\"anchor\":{\"description\":\"<the condition the person ties it to, in their terms; empty when they named none>\",\"requires_source_quote\":true}}],\"questions\":[{\"field\":\"<a field you found nothing for>\",\"question\":\"<one short question the person can answer in a line, or skip>\"}]}";
function anchorProblems(raw, at) {
	if (!isRecord$8(raw)) return [`${at} is a rhetoric entry and needs anchor: {description, requires_source_quote}`];
	const problems = [];
	if (typeof raw["description"] !== "string") problems.push(`${at}.anchor.description must be text (empty when there is no condition)`);
	if (typeof raw["requires_source_quote"] !== "boolean") problems.push(`${at}.anchor.requires_source_quote must be true or false`);
	return problems;
}
/**
* True when an entry carries no anchor in effect: none at all, or the empty
* one an agent fills in for every entry because the shape shows the key (a
* blank description, and no source quote asked for). Such an anchor says
* nothing, so on an entry that is not about rhetoric it is read as absent.
* One that says something there is still an error.
*/
function noAnchor(raw) {
	if (raw === void 0 || raw === null) return true;
	if (!isRecord$8(raw)) return false;
	const description = raw["description"];
	const blank = description === void 0 || typeof description === "string" && description.trim() === "";
	const asks = raw["requires_source_quote"];
	return blank && (asks === void 0 || asks === false);
}
/**
* An extraction counts only for the reaction it was given, and an entry only
* when the span it quotes is really in the person's words. It cannot bring
* words of its own: a quote that is not there is rejected, and so is a
* "version the person had in mind" that they did not write.
*/
function validateExtraction(raw, expected) {
	if (!isRecord$8(raw)) return ["feedback.json is not a JSON object"];
	const problems = [];
	problems.push(...schemaProblems(raw, "bungo-feedback-extract/v1"));
	problems.push(...echoProblems("reaction", raw["reaction"], expected.reactionId, "id", "another reaction"));
	const entries = raw["entries"];
	if (!Array.isArray(entries)) problems.push("entries must be a list (empty when nothing fits)");
	else if (entries.length > 24) problems.push(`entries holds ${entries.length}; at most 24 entries, a person has to read them all`);
	const filled = /* @__PURE__ */ new Set();
	const seen = /* @__PURE__ */ new Set();
	for (const [i, entry] of (Array.isArray(entries) ? entries : []).entries()) {
		const at = `entries[${i}]`;
		if (!isRecord$8(entry)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		const field = entry["field"];
		if (!isFeedbackField(field)) {
			problems.push(`${at}.field must be one of ${FEEDBACK_FIELDS.join(", ")}`);
			continue;
		}
		filled.add(field);
		const quote = entry["quote"];
		if (!nonEmpty$7(quote)) problems.push(`${at} needs quote: the span of the person's words`);
		else if (findSpan(expected.words, quote) === null) problems.push(`${at}.quote is not in the person's words, character for character`);
		const text = entry["text"];
		if (!nonEmpty$7(text)) problems.push(`${at} needs text`);
		else if (text.length > 600) problems.push(tooLong(`${at}.text`, text.length, 600));
		else if (field === "own_version" && findSpan(expected.words, text) === null) problems.push(`${at}.text is the person's own version and must be their words, character for character; it is not in what they said`);
		if (field === "rhetoric") problems.push(...anchorProblems(entry["anchor"], at));
		else if (!noAnchor(entry["anchor"])) problems.push(`${at}.anchor belongs to rhetoric entries only; leave it out of a ${field} entry`);
		const key = `${field}\n${nonEmpty$7(quote) ? tight(quote) : ""}\n${nonEmpty$7(text) ? tight(text) : ""}`;
		if (seen.has(key)) problems.push(`${at} repeats an earlier entry`);
		seen.add(key);
	}
	const questions = raw["questions"];
	if (!Array.isArray(questions)) problems.push("questions must be a list (empty when every field has an entry)");
	const asked = /* @__PURE__ */ new Set();
	for (const [i, item] of (Array.isArray(questions) ? questions : []).entries()) {
		const at = `questions[${i}]`;
		if (!isRecord$8(item) || !isFeedbackField(item["field"])) {
			problems.push(`${at}.field must be one of ${FEEDBACK_FIELDS.join(", ")}`);
			continue;
		}
		const field = item["field"];
		if (filled.has(field)) problems.push(`${at}: "${field}" has an entry; a question is only for a field you found nothing for`);
		if (asked.has(field)) problems.push(`${at}: one question per field; "${field}" has two`);
		asked.add(field);
		const question = item["question"];
		if (!nonEmpty$7(question)) problems.push(`${at} needs a question`);
		else if (question.length > 200) problems.push(tooLong(`${at}.question`, question.length, 200, "keep it to one short line"));
	}
	if (Array.isArray(entries) && Array.isArray(questions)) {
		for (const field of FEEDBACK_FIELDS) if (!filled.has(field) && !asked.has(field)) problems.push(`"${field}" has no entry and no question; give one short question for it`);
	}
	for (const where of abolishedKeys(raw)) problems.push(`${where}: fixed copy and hook types are abolished`);
	return problems;
}
/**
* The entries and questions of a validated extraction. Each quote is taken
* again from the person's own words, so what is kept is their characters.
*/
function extractionOf(raw, words) {
	const doc = raw;
	const entries = [];
	for (const item of doc.entries) {
		const span = findSpan(words, item.quote);
		if (!span) continue;
		const own = item.field === "own_version" ? findSpan(words, item.text) : null;
		entries.push({
			id: `f${entries.length + 1}`,
			field: item.field,
			text: own ? words.slice(own.start, own.end) : item.text.trim(),
			quote: words.slice(span.start, span.end),
			span,
			origin: "extracted",
			...item.field === "rhetoric" && item.anchor ? { anchor: {
				description: item.anchor.description.trim(),
				requires_source_quote: item.anchor.requires_source_quote
			} } : {}
		});
	}
	return {
		entries,
		questions: doc.questions.map((q) => ({
			field: q.field,
			question: q.question.trim()
		}))
	};
}
/** Read the answer to "keep, edit or delete". Null when it is none of them. */
function parseEntryAnswer(answer) {
	const typed = answer.trim().toLowerCase();
	if (typed === "y" || typed === "yes" || typed === "k" || typed === "keep") return "keep";
	if (typed === "e" || typed === "edit") return "edit";
	if (typed === "d" || typed === "delete" || typed === "n" || typed === "no") return "delete";
	return null;
}
/**
* Read an entry the person adds on their own: the field, by its number or
* its name, then their words. Null when no field is named.
*/
function parseAddition(answer) {
	const match = /^\s*([A-Za-z_]+|\d+)\s*[:：.)\s]\s*(\S[\s\S]*)$/.exec(answer);
	if (!match) return null;
	const [, head = "", words = ""] = match;
	const field = /^\d+$/.test(head) ? FEEDBACK_FIELDS[Number(head) - 1] : FEEDBACK_FIELDS.find((f) => f === head.toLowerCase());
	return field !== void 0 && words.trim() !== "" ? {
		field,
		words
	} : null;
}
function feedbackBrief(record) {
	const replay = record.source.kind === "replay" ? record.source : null;
	return {
		schema: "bungo-feedback/v1",
		feedback: record.id,
		reaction: record.reaction,
		round: record.round,
		status: record.status,
		...replay ? { replayed_from: replay.said_at } : {},
		entries: record.entries.map((e) => ({
			id: e.id,
			field: e.field,
			text: e.text,
			quote: e.quote,
			...e.anchor ? { anchor: e.anchor } : {}
		})),
		note: record.status === "confirmed" ? "The person went through these entries: kept, reworded or added each one. They outrank the reviewer's notes." : "These entries were taken by an agent from words that were replayed from a record of what the person said elsewhere. The person has not confirmed them. Work from them, and treat them as a reading of the person's words, not as their confirmation."
	};
}
/** The entries whose rhetoric has to trace to a quote in the material. */
function anchoredEntries(entries) {
	return entries.filter((e) => e.field === "rhetoric" && e.anchor?.requires_source_quote === true);
}
const ANSWERED = [
	"answered",
	"partly",
	"not"
];
const REVIEW_FEEDBACK_SHAPE = "\"feedback\":[{\"entry\":\"<entry id>\",\"variants\":[{\"id\":\"<variant id>\",\"answered\":\"answered|partly|not\",\"note\":\"<short: how this variant answers the entry, or what is missing>\"}]}]";
const REVIEW_RHETORIC_SHAPE = "\"rhetoric\":[{\"variant\":\"<variant id>\",\"line\":\"<one rhetorical line, copied from the variant exactly as it is written>\",\"entry\":\"<id of the rhetoric entry it falls under>\",\"status\":\"traced|rejected\",\"material\":\"<traced only: the name of the material input the quote is in>\",\"quote\":\"<traced only: the words in that file the line rests on, copied exactly>\",\"note\":\"<short>\"}]";
/**
* The part of a draft review that is about the person's feedback: for every
* entry and every variant, whether the variant answered it; and, when a
* rhetoric entry needs source quotes, every rhetorical line with the quote it
* rests on or marked as rejected. A line has to be in the variant as quoted,
* so what is printed as the draft's line is the draft's line.
*/
function validateReviewFeedback(raw, expected) {
	if (expected.entries.length === 0) return [];
	const problems = [];
	const variantIds = expected.variants.map((v) => v.id);
	const items = raw["feedback"];
	if (!Array.isArray(items)) problems.push("feedback must be a list: one item per entry of the person's feedback");
	const list = Array.isArray(items) ? items : [];
	for (const entry of expected.entries) {
		const hit = list.find((item) => isRecord$8(item) && item["entry"] === entry.id);
		if (!isRecord$8(hit)) {
			problems.push(`feedback says nothing about entry "${entry.id}" of the person's feedback`);
			continue;
		}
		const per = Array.isArray(hit["variants"]) ? hit["variants"] : [];
		if (list.filter((item) => isRecord$8(item) && item["entry"] === entry.id).length > 1) problems.push(`feedback speaks to entry "${entry.id}" more than once`);
		const named = per.map((v) => isRecord$8(v) ? String(v["id"]) : "");
		for (const id of new Set(named)) if (!variantIds.includes(id)) problems.push(`feedback on entry "${entry.id}" names "${id}", which is not one of the variants`);
		else if (named.filter((n) => n === id).length > 1) problems.push(`feedback on entry "${entry.id}" speaks to variant "${id}" more than once`);
		for (const id of variantIds) {
			const said = per.find((v) => isRecord$8(v) && v["id"] === id);
			const at = `feedback on entry "${entry.id}", variant "${id}"`;
			if (!isRecord$8(said)) {
				problems.push(`${at}: missing`);
				continue;
			}
			if (!ANSWERED.includes(said["answered"])) problems.push(`${at}: answered must be one of ${ANSWERED.join(", ")}`);
			if (!nonEmpty$7(said["note"])) problems.push(`${at}: needs a short note`);
			else if (said["note"].length > 400) problems.push(tooLong(`${at}: the note`, said["note"].length, 400));
		}
	}
	for (const item of list) if (isRecord$8(item) && !expected.entries.some((e) => e.id === item["entry"])) problems.push(`feedback on "${String(item["entry"])}", which is not an entry of the person's feedback`);
	const anchored = anchoredEntries(expected.entries);
	if (anchored.length === 0) return problems;
	const lines = raw["rhetoric"];
	if (!Array.isArray(lines)) {
		problems.push("rhetoric must be a list: every rhetorical line of every variant, traced to a quote in the material or marked rejected (empty when no variant has one)");
		return problems;
	}
	for (const [i, line] of lines.entries()) {
		const at = `rhetoric[${i}]`;
		if (!isRecord$8(line)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		const variant = expected.variants.find((v) => v.id === line["variant"]);
		if (!variant) {
			problems.push(`${at}.variant is not one of the variants`);
			continue;
		}
		if (!nonEmpty$7(line["line"])) problems.push(`${at} needs line: the rhetorical line as written`);
		else if (tight(line["line"]).length < 4) problems.push(`${at}.line is too short to name a line of the variant; give the whole line`);
		else if (!quotedIn(variant.text, line["line"])) problems.push(`${at}.line is not in variant "${variant.id}" as it is written; copy it exactly`);
		if (!anchored.some((e) => e.id === line["entry"])) problems.push(`${at}.entry must be a rhetoric entry that needs source quotes (${anchored.map((e) => e.id).join(", ")})`);
		if (line["status"] !== "traced" && line["status"] !== "rejected") problems.push(`${at}.status must be traced or rejected`);
		else if (line["status"] === "traced" && (!nonEmpty$7(line["material"]) || !nonEmpty$7(line["quote"]))) problems.push(`${at} is marked traced and needs material and quote: the file and the words in it`);
	}
	return problems;
}
function reviewFeedbackOf(raw) {
	return (isRecord$8(raw) && Array.isArray(raw["feedback"]) ? raw["feedback"] : []).filter(isRecord$8).map((item) => ({
		entry: String(item["entry"]),
		variants: (Array.isArray(item["variants"]) ? item["variants"] : []).filter(isRecord$8).map((v) => ({
			id: String(v["id"]),
			answered: v["answered"],
			note: String(v["note"])
		}))
	}));
}
function reviewRhetoricOf(raw) {
	return (isRecord$8(raw) && Array.isArray(raw["rhetoric"]) ? raw["rhetoric"] : []).filter(isRecord$8).map((line) => ({
		variant: String(line["variant"]),
		line: String(line["line"]),
		entry: String(line["entry"]),
		status: line["status"] === "traced" ? "traced" : "rejected",
		...typeof line["material"] === "string" ? { material: line["material"] } : {},
		...typeof line["quote"] === "string" ? { quote: line["quote"] } : {},
		...typeof line["note"] === "string" ? { note: line["note"] } : {}
	}));
}
/** A material file by the name a packet carries it under, with or without the "material/" in front. */
function materialNamed(materials, name) {
	const bare = name.trim().replace(/^(?:packet\/inputs\/)?material\//, "");
	return materials.find((m) => m.name === bare);
}
/**
* Check every line the reviewer traced against the host's own copy of the
* material. A reviewer's word that a quote exists is not enough: a quote the
* host cannot find in the named file is a fabricated quote, and its line is
* rejected like one that never had a quote.
*/
function checkAnchors(lines, materials) {
	return lines.map((line) => {
		const base = {
			variant: line.variant,
			line: line.line,
			entry: line.entry,
			...line.material !== void 0 ? { material: line.material } : {},
			...line.quote !== void 0 ? { quote: line.quote } : {},
			...line.note !== void 0 && line.note !== "" ? { note: line.note } : {}
		};
		if (line.status !== "traced") return {
			...base,
			status: "rejected",
			why: "reviewer"
		};
		const file = materialNamed(materials, line.material ?? "");
		if (!file) return {
			...base,
			status: "rejected",
			why: "unknown_material"
		};
		if (quoteLength(line.quote ?? "") < 6) return {
			...base,
			status: "rejected",
			why: "quote_too_short"
		};
		if (!quotedInMaterial(file.text, line.quote ?? "")) return {
			...base,
			status: "rejected",
			why: "quote_not_found"
		};
		return {
			...base,
			status: "traced",
			material: file.name
		};
	});
}
/** Why the host rejected a line, in words a person reads. */
function anchorReason(line) {
	switch (line.why) {
		case "quote_not_found": return `the quote the reviewer cited is not in ${line.material ?? "the material"}: "${line.quote ?? ""}"`;
		case "unknown_material": return `the reviewer named "${line.material ?? ""}", which is not part of the material`;
		case "quote_too_short": return `the quote the reviewer cited is too short to check: "${line.quote ?? ""}"`;
		default: return "the reviewer found no quote for it in the material";
	}
}
/** Scripts that are written without spaces between words. */
const UNSPACED = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}";
const UNSPACED_OR_NOT = new RegExp(`[${UNSPACED}]+|[^${UNSPACED}]+`, "gu");
const UNSPACED_FIRST = new RegExp(`^[${UNSPACED}]`, "u");
/**
* The terms of a topic, for a rule a person can check by eye: words of
* letters and digits, three characters or longer, in lower case; and, for
* text written without spaces, every pair of neighbouring characters.
*/
function topicTerms(topic) {
	const terms = /* @__PURE__ */ new Set();
	for (const run of topic.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) for (const part of run.match(UNSPACED_OR_NOT) ?? []) {
		if (!UNSPACED_FIRST.test(part)) {
			if (part.length >= 3) terms.add(part);
			continue;
		}
		const chars = part.match(/./gu) ?? [];
		for (let i = 0; i + 1 < chars.length; i++) terms.add(`${chars[i]}${chars[i + 1]}`);
	}
	return [...terms];
}
/** The terms two topics share, in the order of the first. */
function sharedTerms(a, b) {
	const other = new Set(topicTerms(b));
	return topicTerms(a).filter((term) => other.has(term));
}
/**
* Whether another story's reading of its material is offered to this one.
* The rule: both are written in the same genre, and their topics share at
* least one term. Returns the reason, or null.
*/
function seedReason(mine, other) {
	if (mine.genre === null || other.genre === null || mine.genre !== other.genre) return null;
	if (mine.topic === null || other.topic === null) return null;
	const terms = sharedTerms(mine.topic, other.topic);
	return terms.length > 0 ? {
		genre: mine.genre,
		terms
	} : null;
}
/** The confirmed `material_reading` entries of a story, latest feedback of each reaction only. */
function materialReadings(story) {
	const out = [];
	for (const record of story.records) {
		if (record.type !== "reaction") continue;
		const feedback = feedbackOf(story, record.id);
		if (!feedback || !feedbackConfirmed(feedback)) continue;
		for (const entry of feedback.entries) if (entry.field === "material_reading") out.push({
			text: entry.text,
			quote: entry.quote
		});
	}
	return out;
}
/** The fields whose confirmed entries are filed in the project's voice log. */
const ACCUMULATING_FIELDS = ["rationale", "rhetoric"];
function isAccumulating(field) {
	return ACCUMULATING_FIELDS.includes(field);
}
/**
* Kinds that have entries from two or more different reactions. That is all
* the host can see: whether two entries really say the same thing is judged
* by an agent's proposal, reviewed by another, and confirmed by the person.
*/
function kindsToCompare(entries) {
	return ACCUMULATING_FIELDS.map((kind) => {
		const mine = entries.filter((e) => e.kind === kind);
		return {
			kind,
			entries: mine.length,
			reactions: new Set(mine.map((e) => e.reaction)).size
		};
	}).filter((k) => k.reactions >= 2);
}
// src/core/setup.ts
/**
* Project setup with an agent's help.
*
* The person leads; an agent only assists. An agent's setup work is a work
* packet like any other: it writes proposals into a candidate dir and nothing
* else. What ends up in the project is only what the person confirmed, at a
* terminal or in words their agent relayed, written by the host.
*
* Setup tasks:
*   samples         a writer proposes pairs of contrasting sample lines
*   samples-review  a reviewer, in its own run, reviews exactly those pairs;
*                   the person sees the pairs only after this review passes
*   voice-check     a reviewer compares the voice with the principles and
*                   route skills and reports contradictions; it never picks a side
*   voice-log       a recommender proposes voice-log entries from words the
*                   person already said; the person confirms each one
*   standard        a researcher proposes a recommended scoring standard and
*                   one or two alternatives, each with a one-line reason
*   standard-review a reviewer, in its own run, reviews exactly those
*                   candidates; the person sees them only after it passes
*   principles      a writer proposes edits to the principle skills from the
*                   reactions in the voice log
*   principles-review a reviewer, in its own run, reviews exactly those
*                   edits; the person sees them only after it passes
*
* Setup is a project-level step, not a story stage. Its roles come from the
* same closed list as every other role.
*/
/** Scope name used in routing keys (`setup.<role>`), labels and run ids. */
const SETUP_SCOPE = "setup";
const SETUP_TASKS = [
	"samples",
	"samples-review",
	"voice-check",
	"voice-log",
	"standard",
	"standard-review",
	"principles",
	"principles-review"
];
const SETUP_MODEL = [
	{
		id: "samples",
		role: "writer",
		kind: "content",
		task: "Help the person find the tone they like by showing contrasts, so they do not have to describe it from nothing. Write pairs of sample lines. Both lines of a pair say the same thing to the audience in the project's default goal, in two clearly different ways of speaking. Name how each line sounds in a few plain words. Write only how it sounds: no pass or fail conditions, no layout, no ordering, no model names. The person chooses; nothing you write is recorded as their choice.",
		reviews: [],
		required: ["samples.json"],
		optional: ["notes.md"],
		shape: "{\"pairs\":[{\"id\":\"p1\",\"says\":\"<what both lines say>\",\"a\":{\"text\":\"...\",\"trait\":\"<how this line sounds, a few plain words>\"},\"b\":{\"text\":\"...\",\"trait\":\"...\"}}]}"
	},
	{
		id: "samples-review",
		role: "reviewer",
		kind: "review",
		task: "Review the sample pairs in your inputs as a reader who has not seen how they were written. You run in your own context and you are never their author. Check that both lines of each pair say the same thing, that they differ only in how they speak, that each trait describes its line honestly, that neither line is written to look worse on purpose, and that nothing reads like a rule. Report findings; do not edit the pairs.",
		reviews: ["samples"],
		required: ["review.json"],
		optional: ["notes.md"],
		shape: "{\"verdict\":\"pass|fail\",\"findings\":[{\"target\":\"<pair id>\",\"problem\":\"...\"}],\"cards\":[]}"
	},
	{
		id: "voice-check",
		role: "reviewer",
		kind: "review",
		task: "Compare every sentence of the voice with the principles and route skills listed below. You run in your own context and you wrote none of them. Report each contradiction: name the voice sentence and quote the other sentence exactly as it is written, say what the conflict is, and give one recommended way to resolve it. A contradiction is two sentences that cannot both be followed in the same piece; a difference in emphasis is not one. Do not pick a side and do not edit anything: the person decides. Report an empty list when there is none.",
		reviews: [],
		required: ["voice-check.json"],
		optional: ["notes.md"],
		shape: "{\"flags\":[{\"voice_sentence_id\":\"<id of the voice sentence, from the scope input>\",\"other_skill\":\"<skill id>\",\"other_sentence\":\"<exact quote from that skill, the whole sentence>\",\"problem\":\"...\",\"recommendation\":\"...\"}]}"
	},
	{
		id: "voice-log",
		role: "recommender",
		kind: "synthesis",
		task: "Read the person's recorded words in your inputs. For each thing they said that shows how they want the project to sound, propose one voice-log entry: name the direction in a few plain words and point to the record it comes from. Use the same wording for the same direction, and reuse an existing direction when one fits, so repeated feedback can be counted. Propose nothing the person did not say. The person confirms each entry; nothing is recorded until they do.",
		reviews: [],
		required: ["voice-log.json"],
		optional: ["notes.md"],
		shape: "{\"entries\":[{\"source_ref\":\"<a ref from person-words.json>\",\"direction\":\"<a few plain words>\",\"note\":\"<why these words point that way>\"}]}"
	},
	{
		id: "standard",
		role: "researcher",
		kind: "content",
		task: "Propose what this project's copy should be scored against. The person is not expected to know the names of awards or benchmarks: finding them is your work. From the goal below, propose one recommended scoring standard and one or two alternatives. Each is a short list of bars. A craft bar names a level of writing craft by pointing at a recognised body of judged work that this kind of copy is held to. A performance bar is judged from real data that can be fetched about how comparable pieces did, and says where that data comes from. Give every bar a pass criterion a reviewer can decide, and give each standard one line that says why it suits this goal. Name only benchmarks and data sources that exist and that you checked. Do not invent one, and do not state a number you did not fetch. A standard says how good the copy has to be, never how to build it: no formulas, no templates, no fixed copy or hook types. The person chooses; nothing you write is recorded as their choice.",
		reviews: [],
		required: ["standard-proposal.json"],
		optional: ["notes.md"],
		shape: "{\"candidates\":[{\"id\":\"<short id>\",\"recommended\":true,\"title\":\"...\",\"reason\":\"<one line: why this suits the goal>\",\"bars\":[{\"id\":\"<short id>\",\"kind\":\"craft|performance|other\",\"description\":\"<what is judged, and against what>\",\"pass\":\"<when a reviewer counts it as passed>\",\"evidence_source\":\"<only for data-backed bars: where the real data is fetched from>\"}]},{\"id\":\"<short id>\",\"title\":\"...\",\"reason\":\"...\",\"bars\":[\"...\"]}]}"
	},
	{
		id: "standard-review",
		role: "reviewer",
		kind: "review",
		task: "Review the proposed scoring standards in your inputs as a reader who has not seen how they were written. You run in your own context and you are never their author. For each candidate check that it suits the goal below, that a reviewer could decide every bar from its pass criterion, that each benchmark or data source it names exists and is described honestly, that a data-backed bar names a source real data can be fetched from, that its one-line reason is true of it, and that nothing in it is a formula, a template or a fixed copy or hook type. Pass only when the person could safely choose any of the candidates. Report findings; do not edit them.",
		reviews: ["standard"],
		required: ["review.json"],
		optional: ["notes.md"],
		shape: "{\"verdict\":\"pass|fail\",\"findings\":[{\"target\":\"<candidate id>\",\"problem\":\"...\"}],\"cards\":[]}"
	},
	{
		id: "principles",
		role: "writer",
		kind: "content",
		task: "Read the person's reactions in the voice log in your inputs. Each is what they said, in their own words, after reading a round of drafts. Where several reactions point the same way, propose an edit to one of the principle skills listed below, so that the next piece starts closer to what this person wants. The input may also list single points the person confirmed from those reactions, each with its kind: a rationale (why they decided something) or a rhetoric preference (with the condition it is tied to). When two points of the same kind, from two different reactions, say the same thing in whatever words, that point has come back: propose adding it to the principles, name both in `because` and set `recurs` to their kind. Judge by what they mean, not by shared wording, and keep a rhetoric preference together with its condition. Two points that only sound alike have not come back. An edit adds a passage, replaces one or removes one. Quote the passage you replace or remove exactly as it is written, on one line. Name the voice-log entries each edit rests on, and propose nothing their words do not support. Propose an empty list when nothing is supported yet. A principle says what good copy is like for this project: it is not a formula, a template or a fixed copy or hook type. The person confirms each edit; nothing changes until they do.",
		reviews: [],
		required: ["principles-proposal.json"],
		optional: ["notes.md"],
		shape: "{\"edits\":[{\"id\":\"e1\",\"skill\":\"<id of a principle skill listed above>\",\"change\":\"add|replace|remove\",\"find\":\"<replace and remove only: the passage as it is written, exactly>\",\"text\":\"<add and replace only: the new passage>\",\"because\":[\"<voice-log entry ids>\"],\"recurs\":\"<only for a point that came back: rationale|rhetoric>\",\"note\":\"<why these reactions point this way>\"}]}"
	},
	{
		id: "principles-review",
		role: "reviewer",
		kind: "review",
		task: "Review the proposed principle edits in your inputs as a reader who has not seen how they were written. You run in your own context and you are never their author. For each edit check that the voice-log entries it names really say what it claims, that it goes no further than the person's words, that it does not contradict another principle or the voice, that two points an edit says have come back really say the same thing and are not just worded alike, that a passage it replaces or removes is quoted exactly, and that it is a principle and not a formula, a template or a fixed copy or hook type. Pass only when the person could safely confirm any of the edits. Report findings; do not edit them.",
		reviews: ["principles"],
		required: ["review.json"],
		optional: ["notes.md"],
		shape: "{\"verdict\":\"pass|fail\",\"findings\":[{\"target\":\"<edit id>\",\"problem\":\"...\"}],\"cards\":[]}"
	}
];
function isSetupTask(value) {
	return SETUP_TASKS.includes(value);
}
function setupTaskDef(id, model = SETUP_MODEL) {
	return model.find((t) => t.id === id);
}
/** Roles that do setup work. Routing keys `setup.<role>` are valid for these only. */
function setupRoles(model = SETUP_MODEL) {
	return [...new Set(model.map((t) => t.role))];
}
/** Structural rules of the setup model. Proposals a person will be shown need a review by another role. */
function setupModelProblems(model) {
	const problems = [];
	for (const task of model) {
		if (task.kind === "content") {
			const reviewers = model.filter((t) => t.kind === "review" && t.reviews.includes(task.id));
			if (reviewers.length === 0) problems.push(`${task.id}: content task has no reviewing task`);
			for (const reviewer of reviewers) if (reviewer.role === task.role) problems.push(`${task.id}: "${reviewer.id}" reviews it with the same role`);
		}
		if (task.reviews.includes(task.id)) problems.push(`${task.id}: a task cannot review itself`);
	}
	return problems;
}
function isRecord$7(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function nonEmpty$6(value) {
	return typeof value === "string" && value.trim() !== "";
}
/** Whitespace-insensitive form of a sentence, used to compare and to find quotes. */
function squash$1(text) {
	return text.replace(/\s+/g, " ").trim();
}
function validateSamples(raw) {
	if (!isRecord$7(raw)) return ["samples.json is not a JSON object"];
	const problems = [];
	problems.push(...schemaProblems(raw, "bungo-voice-samples/v1"));
	const pairs = raw["pairs"];
	if (!Array.isArray(pairs) || pairs.length === 0) problems.push("pairs must be a non-empty list");
	else if (pairs.length > 12) problems.push(`at most 12 pairs; a person has to read them all`);
	const seen = /* @__PURE__ */ new Set();
	for (const [i, pair] of (Array.isArray(pairs) ? pairs : []).entries()) {
		const at = `pairs[${i}]`;
		if (!isRecord$7(pair)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		if (!nonEmpty$6(pair["id"])) problems.push(`${at} needs an id`);
		else if (seen.has(pair["id"])) problems.push(`${at}: id "${pair["id"]}" is used twice`);
		else seen.add(pair["id"]);
		if (!nonEmpty$6(pair["says"])) problems.push(`${at} needs says: what both lines say`);
		const lines = [];
		for (const side of ["a", "b"]) {
			const line = pair[side];
			if (!isRecord$7(line) || !nonEmpty$6(line["text"]) || !nonEmpty$6(line["trait"])) problems.push(`${at}.${side} needs text and trait`);
			else lines.push({
				text: line["text"],
				trait: line["trait"]
			});
		}
		const [a, b] = lines;
		if (a && b) {
			if (squash$1(a.text) === squash$1(b.text)) problems.push(`${at}: both lines are the same text`);
			if (directionKey(a.trait) === directionKey(b.trait)) problems.push(`${at}: both lines carry the same trait, so the pair shows no contrast`);
		}
	}
	for (const where of abolishedKeys(raw)) problems.push(`${where}: fixed copy and hook types are abolished`);
	return problems;
}
/**
* The latest independent review of exactly this candidate, or null.
* A review counts only when it comes from a different run and a different
* role than the author, and names the candidate's attempt and bytes.
*/
function independentReview(candidate, reviews) {
	const counted = reviews.filter((r) => r.run_id !== candidate.run_id && r.role !== candidate.role && r.targets.some((t) => t.attempt_id === candidate.attempt_id && t.tree_sha256 === candidate.tree_sha256));
	return counted[counted.length - 1] ?? null;
}
/** Read a person's answer to "a, b or neither". Null when it is none of them. */
function parseChoice(answer) {
	const word = (answer.trim().split(/\s+/)[0] ?? "").toLowerCase().replace(/[^a-z]/g, "");
	if (answer.trim() === "" || word === "neither" || word === "skip") return "skip";
	if (word === "a" || word === "b") return word;
	return null;
}
/** Two directions are the same when they read the same apart from case and spacing. */
function directionKey(direction) {
	return squash$1(direction).toLowerCase();
}
/**
* Directions that enough confirmed entries point to since the voice was last
* confirmed. Below the threshold nothing is proposed. Confirming the voice
* again, changed or not, answers the proposal and starts the count over.
*/
function voiceUpdateProposals(entries, since, threshold = 3) {
	const groups = /* @__PURE__ */ new Map();
	for (const entry of entries) {
		if (!fromPerson(entry.source)) continue;
		if (entry.kind === "reaction" || isAccumulating(entry.kind)) continue;
		if (since !== null && entry.recorded_at <= since) continue;
		const key = directionKey(entry.direction);
		const group = groups.get(key) ?? {
			direction: entry.direction,
			count: 0,
			entries: []
		};
		group.count += 1;
		group.entries.push(entry.id);
		groups.set(key, group);
	}
	return [...groups.values()].filter((g) => g.count >= threshold);
}
/** A proposal may only point at words the host handed out; it cannot bring its own. */
function validateVoiceLogProposal(raw, allowedRefs) {
	if (!isRecord$7(raw)) return ["voice-log.json is not a JSON object"];
	const problems = [];
	problems.push(...schemaProblems(raw, "bungo-voice-log-proposal/v1"));
	const entries = raw["entries"];
	if (!Array.isArray(entries)) problems.push("entries must be a list (empty when there is none)");
	const seen = /* @__PURE__ */ new Set();
	for (const [i, entry] of (Array.isArray(entries) ? entries : []).entries()) {
		const at = `entries[${i}]`;
		if (!isRecord$7(entry)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		const ref = entry["source_ref"];
		if (!nonEmpty$6(ref) || !allowedRefs.includes(ref)) {
			problems.push(`${at}.source_ref must be one of the refs in person-words.json`);
			continue;
		}
		if (!nonEmpty$6(entry["direction"])) problems.push(`${at} needs a direction`);
		else if (entry["direction"].length > 80) problems.push(`${at}.direction is longer than 80 characters`);
		else {
			const key = `${ref}\n${directionKey(entry["direction"])}`;
			if (seen.has(key)) problems.push(`${at} repeats an earlier entry`);
			seen.add(key);
		}
		if (!nonEmpty$6(entry["note"])) problems.push(`${at} needs a note`);
	}
	return problems;
}
/** Read a person's answer to a proposed entry. Anything but yes or "direction: ..." skips it. */
function parseLogAnswer(answer, proposed) {
	const typed = answer.trim();
	if (typed.toLowerCase() === "yes" || typed.toLowerCase() === "y") return {
		record: true,
		direction: proposed
	};
	const own = /^direction:\s*(\S.*)$/i.exec(typed);
	if (own?.[1] !== void 0) return {
		record: true,
		direction: own[1].trim()
	};
	return { record: false };
}
const SENTENCE_END = /(?:[.!?]+["'”’)\]]*(?=\s|$)|[。！？]+[”’）」』]*)/g;
const LINE_MARKER = /^(?:\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s?))+/;
/**
* Split markdown into sentences the same way every time: frontmatter and
* code blocks are left out, list items and headings stand on their own, and
* wrapped lines are read as one. Every piece is a run of the text as it is
* written, so it can be found again word for word.
*/
function splitSentences(text) {
	const body = text.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/, "").replace(/```[\s\S]*?```/g, "\n\n");
	const units = [];
	let open = false;
	for (const raw of body.split(/\r?\n/)) {
		if (raw.trim() === "") {
			open = false;
			continue;
		}
		const marked = LINE_MARKER.test(raw);
		const line = raw.replace(LINE_MARKER, "").trim();
		if (line === "") {
			open = false;
			continue;
		}
		if (open && !marked) units[units.length - 1] = `${units[units.length - 1]} ${line}`;
		else units.push(line);
		open = true;
	}
	const out = [];
	for (const unit of units) {
		let from = 0;
		const pieces = [];
		for (const match of unit.matchAll(SENTENCE_END)) {
			const end = match.index + match[0].length;
			pieces.push(unit.slice(from, end));
			from = end;
		}
		pieces.push(unit.slice(from));
		for (const piece of pieces) {
			const sentence = squash$1(piece);
			if (/[\p{L}\p{N}]/u.test(sentence)) out.push(sentence);
		}
	}
	return out;
}
/** The sentences of a skill's files, each once, with stable ids. */
function scopedSentences(texts) {
	const seen = /* @__PURE__ */ new Map();
	for (const text of texts) for (const sentence of splitSentences(text)) {
		const id = `s-${digestJson(sentence).slice(0, 8)}`;
		if (!seen.has(id)) seen.set(id, {
			id,
			text: sentence
		});
	}
	return [...seen.values()];
}
function voiceCheckScope(voice, skills, known) {
	return {
		schema: "bungo-voice-check-scope/v1",
		voice: {
			skill: voice.id,
			tree_sha256: voice.tree_sha256
		},
		sentences: scopedSentences(voice.texts),
		skills: skills.map((s) => ({
			id: s.id,
			tree_sha256: s.tree_sha256
		})),
		known: known.filter((f) => f.live).map((f) => ({
			voice_sentence: f.voice_sentence,
			other_skill: f.other_skill,
			other_sentence: f.other_sentence,
			state: f.decided ? "decided" : "undecided"
		}))
	};
}
function contradictionId(voiceSkill, voiceSentence, otherSkill, otherSentence) {
	return digestJson({
		voice: voiceSkill,
		voice_sentence: squash$1(voiceSentence),
		other: otherSkill,
		other_sentence: squash$1(otherSentence)
	});
}
function quoted$1(texts, sentence) {
	const needle = squash$1(sentence);
	return needle !== "" && texts.some((text) => squash$1(text).includes(needle));
}
/**
* A check counts only for the skills it was given, and a flag only when both
* sentences it quotes are really there.
*/
function validateVoiceCheck(raw, expected) {
	if (!isRecord$7(raw)) return ["voice-check.json is not a JSON object"];
	const problems = [];
	problems.push(...schemaProblems(raw, "bungo-voice-check/v1"));
	const voice = raw["voice"];
	if (voice !== void 0 && voice !== null && !isRecord$7(voice)) problems.push("voice must be an object when it is given (it may be left out)");
	else if (isRecord$7(voice)) problems.push(...echoProblems("voice.skill", voice["skill"], expected.voice.id, "id", "another voice"), ...echoProblems("voice.tree_sha256", voice["tree_sha256"], expected.voice.tree_sha256, "digest", "another version of the voice"));
	const flags = raw["flags"];
	if (!Array.isArray(flags)) problems.push("flags must be a list (empty when there is none)");
	for (const [i, flag] of (Array.isArray(flags) ? flags : []).entries()) {
		const at = `flags[${i}]`;
		if (!isRecord$7(flag)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		const other = expected.others.find((s) => s.id === flag["other_skill"]);
		if (!other) {
			problems.push(`${at}.other_skill is not one of the skills this check was given`);
			continue;
		}
		const sentenceId = flag["voice_sentence_id"];
		if (sentenceId !== void 0) {
			if (!(expected.sentences ?? []).some((s) => s.id === sentenceId)) problems.push(`${at}.voice_sentence_id is not one of the sentence ids in the scope`);
		} else if (!nonEmpty$6(flag["voice_sentence"]) || !quoted$1(expected.voice.texts, flag["voice_sentence"])) problems.push(`${at}.voice_sentence does not appear in the voice, word for word; name the sentence by voice_sentence_id from the scope instead`);
		if (!nonEmpty$6(flag["other_sentence"]) || !quoted$1(other.texts, flag["other_sentence"])) problems.push(`${at}.other_sentence does not appear in "${other.id}", word for word`);
		if (!nonEmpty$6(flag["problem"])) problems.push(`${at} needs the problem`);
		if (!nonEmpty$6(flag["recommendation"])) problems.push(`${at} needs a recommendation for the person`);
	}
	return problems;
}
/** The whole sentence a quote sits in, as the host splits the text; the quote itself when it spans more. */
function wholeSentence(texts, quote) {
	const needle = squash$1(quote);
	for (const sentence of scopedSentences(texts)) if (sentence.text.includes(needle)) return sentence.text;
	return needle;
}
/**
* Flags of a validated check, with their identities, one per pair of
* sentences. Both sentences are taken in the host's own split of the text,
* not in the span the reviewer happened to quote, so the same pair has the
* same identity from one run to the next.
*/
function flagsFromCheck(raw, voiceSkill, texts) {
	const flags = isRecord$7(raw) && Array.isArray(raw["flags"]) ? raw["flags"] : [];
	const scope = texts ? scopedSentences(texts.voice) : [];
	const out = /* @__PURE__ */ new Map();
	for (const flag of flags) {
		if (!isRecord$7(flag)) continue;
		const voiceSentence = scope.find((s) => s.id === flag["voice_sentence_id"])?.text ?? (texts ? wholeSentence(texts.voice, String(flag["voice_sentence"])) : squash$1(String(flag["voice_sentence"])));
		const otherSkill = String(flag["other_skill"]);
		const otherSentence = texts ? wholeSentence(texts.others[otherSkill] ?? [], String(flag["other_sentence"])) : squash$1(String(flag["other_sentence"]));
		const id = contradictionId(voiceSkill, voiceSentence, otherSkill, otherSentence);
		if (out.has(id)) continue;
		out.set(id, {
			id,
			voice_sentence: voiceSentence,
			other_skill: otherSkill,
			other_sentence: otherSentence,
			problem: String(flag["problem"]),
			recommendation: String(flag["recommendation"])
		});
	}
	return [...out.values()];
}
/**
* Where each recorded flag stands now. A flag stops being live when either
* sentence is reworded or removed; it is decided when a person said so. Only
* a live, undecided flag blocks.
*/
function flagStatuses(record, decisions, texts) {
	if (!record) return [];
	const decided = new Set(decisions.filter((d) => fromPerson(d.source)).map((d) => d.flag_id));
	return record.flags.map((flag) => ({
		...flag,
		live: quoted$1(texts.voice, flag.voice_sentence) && quoted$1(texts.others[flag.other_skill] ?? [], flag.other_sentence),
		decided: decided.has(flag.id)
	}));
}
/**
* A decision's id: the digest of the record as it was written. Decisions are
* appended and never edited, so the id does not change.
*/
function decisionId(decision) {
	return digestJson(decision);
}
/**
* Where each of the person's decisions stands. For each flag the latest one
* is current and every earlier one is superseded, so a flag has at most one
* current decision whatever the file holds; `supersedes` records which one a
* revision replaced. Records not from a person count for nothing.
*/
function decisionStates(decisions) {
	const own = decisions.filter((d) => fromPerson(d.source));
	const ids = own.map(decisionId);
	return own.map((d, i) => {
		const later = own.findIndex((e, j) => j > i && e.flag_id === d.flag_id);
		return {
			id: ids[i],
			flag_id: d.flag_id,
			verbatim: d.verbatim,
			source: d.source,
			recorded_at: d.recorded_at,
			state: later === -1 ? "current" : "superseded",
			...d.supersedes !== void 0 ? { supersedes: d.supersedes } : {},
			...later === -1 ? {} : { superseded_by: ids[later] }
		};
	});
}
/** The person's current decision for a flag, or undefined when they have not decided it. */
function currentDecision(decisions, flagId) {
	return decisions.findLast((d) => d.flag_id === flagId && fromPerson(d.source));
}
function openContradictions(statuses) {
	return statuses.filter((s) => s.live && !s.decided);
}
function overlaps(a, b) {
	const x = squash$1(a);
	const y = squash$1(b);
	return x.includes(y) || y.includes(x);
}
/**
* True when two flags are about the same pair of sentences, even when one
* run quoted a shorter span of a sentence than the other.
*/
function samePair(a, b) {
	return a.other_skill === b.other_skill && overlaps(a.voice_sentence, b.voice_sentence) && overlaps(a.other_sentence, b.other_sentence);
}
/**
* Flags to record after a new check. A later check cannot make an earlier
* flag disappear: flags that are still live are kept until a person decides
* them or the wording changes. A new check that raises a pair already on
* record raises nothing new: the earlier flag stays, with its identity and
* with the person's decision when there is one.
*/
function mergeFlags(previous, fresh) {
	const out = [...previous.filter((f) => f.live).map(({ live: _live, decided: _decided, ...flag }) => flag)];
	for (const flag of fresh) {
		if (out.some((known) => known.id === flag.id || samePair(known, flag))) continue;
		out.push(flag);
	}
	return out;
}
/**
* The skills a voice is compared with: everything locked on the principles
* and route axes. A persona says how an agent talks to the person, not how
* the copy reads, so it cannot contradict the voice and is not compared.
*/
function skillsToCheck(locked, voiceSkill) {
	return Object.entries(locked).filter(([id, info]) => id !== voiceSkill && (info.axis === "principles" || info.axis === "route")).map(([id, info]) => ({
		id,
		tree_sha256: info.tree_sha256
	})).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
function voiceCheckState(record, locked, voiceSkill) {
	if (skillsToCheck(locked, voiceSkill).length === 0) return "not_needed";
	if (voiceCheckCurrent(record, locked, voiceSkill)) return "current";
	return record && record.voice.skill === voiceSkill ? "stale" : "never_run";
}
/** True when the recorded check covers the voice and the other skills exactly as they are locked now. */
function voiceCheckCurrent(record, locked, voiceSkill) {
	if (!record || record.voice.skill !== voiceSkill) return false;
	if (locked[voiceSkill]?.tree_sha256 !== record.voice.tree_sha256) return false;
	const now = skillsToCheck(locked, voiceSkill);
	return now.length === record.checked.length && now.every((s, i) => {
		const was = record.checked[i];
		return was !== void 0 && was.id === s.id && was.tree_sha256 === s.tree_sha256;
	});
}
const PRINCIPLE_CHANGES = [
	"add",
	"replace",
	"remove"
];
function occurrences(texts, needle) {
	let count = 0;
	for (const text of texts) {
		let at = text.indexOf(needle);
		while (at !== -1) {
			count += 1;
			at = text.indexOf(needle, at + needle.length);
		}
	}
	return count;
}
/**
* A proposal may only edit the principle skills it was given, and only rest
* on voice-log entries the host handed out: it cannot bring words of its own.
*/
function validatePrinciplesProposal(raw, expected) {
	if (!isRecord$7(raw)) return ["principles-proposal.json is not a JSON object"];
	const problems = [];
	problems.push(...schemaProblems(raw, "bungo-principles-proposal/v1"));
	const edits = raw["edits"];
	if (!Array.isArray(edits)) problems.push("edits must be a list (empty when nothing is supported)");
	const seen = /* @__PURE__ */ new Set();
	for (const [i, edit] of (Array.isArray(edits) ? edits : []).entries()) {
		const at = `edits[${i}]`;
		if (!isRecord$7(edit)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		if (!nonEmpty$6(edit["id"])) problems.push(`${at} needs an id`);
		else if (seen.has(edit["id"])) problems.push(`${at}: id "${edit["id"]}" is used twice`);
		else seen.add(edit["id"]);
		const skill = expected.skills.find((s) => s.id === edit["skill"]);
		if (!skill) {
			problems.push(`${at}.skill is not one of the principle skills this task was given`);
			continue;
		}
		const change = edit["change"];
		if (!PRINCIPLE_CHANGES.includes(change)) {
			problems.push(`${at}.change must be one of ${PRINCIPLE_CHANGES.join(", ")}`);
			continue;
		}
		if (change !== "add") {
			const find = edit["find"];
			if (!nonEmpty$6(find)) problems.push(`${at} needs find: the passage as it is written`);
			else if (occurrences(skill.texts, find) !== 1) problems.push(`${at}.find must appear exactly once in "${skill.id}", word for word; it appears ${occurrences(skill.texts, find)} time(s)`);
		}
		if (change !== "remove" && !nonEmpty$6(edit["text"])) problems.push(`${at} needs text`);
		const because = edit["because"];
		if (!Array.isArray(because) || because.length === 0 || !because.every((id) => typeof id === "string" && expected.entryIds.includes(id))) problems.push(`${at}.because must name voice-log entries from the input, at least one`);
		const recurs = edit["recurs"];
		if (recurs !== void 0 && recurs !== null) {
			if (typeof recurs !== "string" || !isAccumulating(recurs)) problems.push(`${at}.recurs must be rationale or rhetoric, or left out`);
			else {
				const named = (expected.points ?? []).filter((p) => p.kind === recurs && Array.isArray(because) && because.includes(p.id));
				if (new Set(named.map((p) => p.reaction)).size < 2) problems.push(`${at}.recurs says a ${recurs} came back, so because must name ${recurs} entries from at least two different reactions`);
			}
		}
		if (!nonEmpty$6(edit["note"])) problems.push(`${at} needs a note`);
	}
	for (const where of abolishedKeys(raw)) problems.push(`${where}: fixed copy and hook types are abolished`);
	return problems;
}
/** The edits of a validated proposal. */
function editsOf(raw) {
	return (isRecord$7(raw) && Array.isArray(raw["edits"]) ? raw["edits"] : []).filter(isRecord$7).map((e) => ({
		id: String(e["id"]),
		skill: String(e["skill"]),
		change: e["change"],
		...typeof e["find"] === "string" ? { find: e["find"] } : {},
		...typeof e["text"] === "string" ? { text: e["text"] } : {},
		because: e["because"].slice(),
		...typeof e["recurs"] === "string" && isAccumulating(e["recurs"]) ? { recurs: e["recurs"] } : {},
		note: String(e["note"])
	}));
}
/**
* Apply one edit to the text of a file. Null when the passage it names is
* not there exactly once, so nothing is changed on a guess.
*/
function applyPrincipleEdit(text, edit) {
	if (edit.change === "add") return `${text.trimEnd()}\n\n${(edit.text ?? "").trim()}\n`;
	const find = edit.find ?? "";
	if (find === "" || occurrences([text], find) !== 1) return null;
	const at = text.indexOf(find);
	const next = edit.change === "replace" ? (edit.text ?? "").trim() : "";
	return `${text.slice(0, at)}${next}${text.slice(at + find.length)}`;
}
/** Reactions in the voice log that no confirmed principles update was made from yet. */
function reactionsSinceUpdate(entries, updates) {
	const answered = new Set(updates.flatMap((update) => update.entries ?? []));
	return entries.filter((e) => e.kind === "reaction" && fromPerson(e.source) && !answered.has(e.id));
}
/**
* Single points of reactions (a rationale, a rhetoric preference) that a
* person confirmed and no principles update was made from yet.
*/
function pointsSinceUpdate(entries, updates) {
	const answered = new Set(updates.flatMap((update) => update.entries ?? []));
	return entries.filter((e) => isAccumulating(e.kind) && fromPerson(e.source) && !answered.has(e.id));
}
// src/core/compose.ts
/**
* Three-axis skill composition over layered rules.
*
* Layers apply from the outside in: shared -> brand -> series -> story, then an
* optional invocation layer (the `--with` flag). Inside each layer the general
* settings apply first, then the stage settings, then the role settings.
*
* - Lists are unions. A skill missing from one layer never removes it.
* - Removal needs an explicit `skills_remove` entry with a reason.
* - Hard rules and required gates only grow.
* - The same skill pinned to two digests, or placed on two axes, is an error.
*
* The layers also carry the project's own choices that bungo never fills in:
* agent routes, the review-round cap, the genres it writes in, which optional
* modules run, and how many reactions make a principles update due.
*/
const LAYER_KINDS = [
	"shared",
	"brand",
	"series",
	"story",
	"invocation"
];
const LAYER_KEYS = /* @__PURE__ */ new Set([
	"schema",
	"layer",
	"id",
	"skills",
	"skills_remove",
	"hard_rules",
	"required_gates",
	"routing",
	"review_loop",
	"fill",
	"stages",
	"genres",
	"genre",
	"modules",
	"topic",
	"material",
	"compounding",
	"techniques"
]);
const GENRE_ID = /^[a-z0-9][a-z0-9-]*$/;
/**
* Keys that would weaken a gate or a hard rule. They are rejected by name.
* Optional modules are switched with `modules`; independent review of a
* draft is not a module and has no switch.
*/
const WEAKENING_KEYS = /* @__PURE__ */ new Set([
	"independent_review",
	"adopt_after_independent_review",
	"required_gates_remove",
	"gates_remove",
	"disable_gates",
	"hard_rules_remove",
	"skip_review"
]);
function isRecord$6(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function refId(ref) {
	return typeof ref === "string" ? ref : ref.id;
}
function checkSkillSet(skills, where) {
	if (skills === void 0) return;
	if (!isRecord$6(skills)) throw configError("invalid_layer", `${where}.skills: expected an object.`);
	for (const [axis, list] of Object.entries(skills)) {
		if (!AXES.includes(axis)) throw configError("invalid_layer", `${where}.skills: unknown axis "${axis}". Axes: ${AXES.join(", ")}.`);
		if (!Array.isArray(list)) throw configError("invalid_layer", `${where}.skills.${axis}: expected a list.`);
		for (const ref of list) if (!(typeof ref === "string" && ref.length > 0 || isRecord$6(ref) && typeof ref["id"] === "string" && ref["id"].length > 0)) throw configError("invalid_layer", `${where}.skills.${axis}: each entry is an id or {id, digest}.`);
	}
}
function checkModules(raw, where) {
	if (raw === void 0) return;
	if (!isRecord$6(raw)) throw configError("invalid_layer", `${where}: expected an object.`);
	for (const [name, value] of Object.entries(raw)) {
		if (!isModule(name)) throw configError("unknown_module", `${where}: unknown module "${name}". Modules: ${MODULES.join(", ")}.`);
		if (typeof value !== "boolean") throw configError("invalid_layer", `${where}.${name}: expected true or false.`);
	}
}
function checkScope(raw, where, allowed) {
	if (!isRecord$6(raw)) throw configError("invalid_layer", `${where}: expected an object.`);
	for (const key of Object.keys(raw)) {
		if (WEAKENING_KEYS.has(key)) throw configError("gate_cannot_be_weakened", `${where}: "${key}" is not a setting. Required gates and hard rules can only be strengthened.`);
		if (!allowed.has(key)) throw configError("invalid_layer", `${where}: unknown key "${key}".`);
	}
	checkSkillSet(raw["skills"], where);
	const removals = raw["skills_remove"];
	if (removals !== void 0) {
		if (!Array.isArray(removals)) throw configError("invalid_layer", `${where}.skills_remove: expected a list.`);
		for (const item of removals) {
			if (!isRecord$6(item) || typeof item["id"] !== "string") throw configError("invalid_layer", `${where}.skills_remove: each entry needs an id.`);
			if (typeof item["reason"] !== "string" || item["reason"].trim() === "") throw configError("removal_needs_reason", `${where}.skills_remove: removing "${item["id"]}" needs a stated reason.`);
		}
	}
}
/** Parse and validate one layer file. Throws a config error on anything odd. */
function parseLayer(raw, where) {
	checkScope(raw, where, LAYER_KEYS);
	const layer = raw;
	if (layer["schema"] !== "bungo-layer/v1") throw configError("invalid_layer", `${where}: schema must be "bungo-layer/v1".`);
	if (typeof layer["layer"] !== "string" || !LAYER_KINDS.includes(layer["layer"])) throw configError("invalid_layer", `${where}: layer must be one of ${LAYER_KINDS.join(", ")}.`);
	if (typeof layer["id"] !== "string" || layer["id"] === "") throw configError("invalid_layer", `${where}: id is required.`);
	if (layer["layer"] === "invocation" && layer["skills_remove"] !== void 0) throw configError("invocation_cannot_remove", `${where}: the --with flag can only add skills.`);
	const hard = layer["hard_rules"];
	if (hard !== void 0) {
		if (!Array.isArray(hard)) throw configError("invalid_layer", `${where}.hard_rules: expected a list.`);
		for (const rule of hard) if (!isRecord$6(rule) || typeof rule["id"] !== "string" || typeof rule["text"] !== "string") throw configError("invalid_layer", `${where}.hard_rules: each rule needs id and text.`);
	}
	const gates = layer["required_gates"];
	if (gates !== void 0) {
		if (!isRecord$6(gates)) throw configError("invalid_layer", `${where}.required_gates: expected an object.`);
		for (const [stage, list] of Object.entries(gates)) {
			if (!isStage(stage)) throw configError("unknown_stage", `${where}.required_gates: unknown stage "${stage}".`);
			if (!Array.isArray(list) || list.some((g) => typeof g !== "string" || g === "")) throw configError("invalid_layer", `${where}.required_gates.${stage}: expected a list of gate ids.`);
		}
	}
	const routing = layer["routing"];
	if (routing !== void 0) {
		if (!isRecord$6(routing)) throw configError("invalid_layer", `${where}.routing: expected an object.`);
		for (const [key, spec] of Object.entries(routing)) {
			checkRouteKey(key, `${where}.routing`);
			const blank = (value) => typeof value !== "string" || value.trim() === "";
			if (isPlaceholderRoute(spec)) continue;
			if (!isRecord$6(spec) || blank(spec["kind"]) || blank(spec["model"]) || blank(spec["effort"])) throw configError("invalid_layer", `${where}.routing.${key}: needs kind, model and effort. bungo does not fill any of them in.`);
			if (spec["permission_mode"] !== void 0 && (typeof spec["permission_mode"] !== "string" || ![
				"auto",
				"acceptEdits",
				"bypassPermissions"
			].includes(spec["permission_mode"]))) throw configError("invalid_layer", `${where}.routing.${key}: permission_mode must be "auto", "acceptEdits" or "bypassPermissions". bungo does not substitute another mode.`);
		}
	}
	const techniques = layer["techniques"];
	if (techniques !== void 0 && (!Array.isArray(techniques) || techniques.some((t) => typeof t !== "string" || t.trim() === "") || new Set(techniques).size !== techniques.length)) throw configError("invalid_layer", `${where}.techniques: expected a list of skill ids, each once.`);
	const loop = layer["review_loop"];
	if (loop !== void 0) {
		const rounds = isRecord$6(loop) ? loop["max_rounds"] : void 0;
		if (!isRecord$6(loop) || Object.keys(loop).some((key) => key !== "max_rounds") || typeof rounds !== "number" || !Number.isInteger(rounds) || rounds < 1) throw configError("invalid_layer", `${where}.review_loop: needs max_rounds, a whole number of at least 1, and nothing else. bungo does not fill it in.`);
	}
	const fill = layer["fill"];
	if (fill !== void 0) {
		const whole = (value) => typeof value === "number" && Number.isInteger(value) && value >= 1;
		if (!isRecord$6(fill) || Object.keys(fill).some((key) => key !== "max_attempts" && key !== "max_gaps") || !whole(fill["max_attempts"]) || !whole(fill["max_gaps"])) throw configError("invalid_layer", `${where}.fill: needs max_attempts and max_gaps, each a whole number of at least 1, and nothing else. bungo does not fill either in.`);
	}
	const genres = layer["genres"];
	if (genres !== void 0) {
		if (!isRecord$6(genres)) throw configError("invalid_layer", `${where}.genres: expected an object.`);
		for (const [id, def] of Object.entries(genres)) {
			const at = `${where}.genres.${id}`;
			if (!GENRE_ID.test(id)) throw configError("invalid_layer", `${at}: a genre id uses lowercase letters, digits and "-".`);
			if (!isRecord$6(def)) throw configError("invalid_layer", `${at}: expected an object.`);
			for (const key of Object.keys(def)) if (![
				"kind",
				"description",
				"skills",
				"modules"
			].includes(key)) throw configError("invalid_layer", `${at}: unknown key "${key}".`);
			for (const key of ["kind", "description"]) if (def[key] !== void 0 && (typeof def[key] !== "string" || def[key].trim() === "")) throw configError("invalid_layer", `${at}.${key}: expected some text.`);
			checkSkillSet(def["skills"], at);
			checkModules(def["modules"], `${at}.modules`);
		}
	}
	if (layer["genre"] !== void 0 && (typeof layer["genre"] !== "string" || layer["genre"] === "")) throw configError("invalid_layer", `${where}.genre: expected a genre id.`);
	checkModules(layer["modules"], `${where}.modules`);
	for (const key of ["topic", "material"]) if (layer[key] !== void 0 && layer["layer"] !== "story") throw configError("invalid_layer", `${where}.${key}: only a story layer says what one piece is about and what it is written from.`);
	if (layer["topic"] !== void 0 && (typeof layer["topic"] !== "string" || layer["topic"].trim() === "")) throw configError("invalid_layer", `${where}.topic: expected some text.`);
	const material = layer["material"];
	if (material !== void 0) {
		if (!Array.isArray(material)) throw configError("invalid_layer", `${where}.material: expected a list.`);
		for (const [i, item] of material.entries()) {
			if (!(isRecord$6(item) && typeof item["path"] === "string" && item["path"].trim() !== "" && (item["kind"] === void 0 || typeof item["kind"] === "string" && item["kind"] !== "") && Object.keys(item).every((key) => key === "path" || key === "kind"))) throw configError("invalid_layer", `${where}.material[${i}]: each entry is {path, kind?}, with the path relative to the project root.`);
			if (item["kind"] === "fetched") throw configError("invalid_layer", `${where}.material[${i}]: kind "${FETCHED_KIND}" is for what bungo's own fill step fetched. Use another word for a file you attach.`);
		}
	}
	const compounding = layer["compounding"];
	if (compounding !== void 0) {
		const count = isRecord$6(compounding) ? compounding["reactions_before_update"] : void 0;
		if (!isRecord$6(compounding) || Object.keys(compounding).some((key) => key !== "reactions_before_update") || typeof count !== "number" || !Number.isInteger(count) || count < 1) throw configError("invalid_layer", `${where}.compounding: needs reactions_before_update, a whole number of at least 1, and nothing else. bungo does not fill it in.`);
	}
	const stages = layer["stages"];
	if (stages !== void 0) {
		if (!isRecord$6(stages)) throw configError("invalid_layer", `${where}.stages: expected an object.`);
		for (const [stage, stageRules] of Object.entries(stages)) {
			if (!isStage(stage)) throw configError("unknown_stage", `${where}.stages: unknown stage "${stage}".`);
			checkScope(stageRules, `${where}.stages.${stage}`, /* @__PURE__ */ new Set([
				"skills",
				"skills_remove",
				"roles"
			]));
			const roles = stageRules["roles"];
			if (roles !== void 0) {
				if (!isRecord$6(roles)) throw configError("invalid_layer", `${where}.stages.${stage}.roles: expected an object.`);
				for (const [role, roleRules] of Object.entries(roles)) {
					if (!isRole(role)) throw configError("unknown_role", `${where}.stages.${stage}.roles: unknown role "${role}".`);
					roleDef(stage, role);
					if (layer["layer"] === "invocation" && isRecord$6(roleRules) && roleRules["skills_remove"] !== void 0) throw configError("invocation_cannot_remove", `${where}: the --with flag can only add skills.`);
					checkScope(roleRules, `${where}.stages.${stage}.roles.${role}`, /* @__PURE__ */ new Set(["skills", "skills_remove"]));
				}
			}
		}
	}
	return raw;
}
/** True for a route a person has not filled in yet: kind, model and effort all empty. */
function isPlaceholderRoute(spec) {
	return isRecord$6(spec) && Object.keys(spec).length === 3 && [
		"kind",
		"model",
		"effort"
	].every((field) => spec[field] === "");
}
function checkRouteKey(key, where) {
	const parts = key.split(".");
	if (parts.length === 1 && isRole(key)) return;
	const [stage, role] = parts;
	if (parts.length === 2 && stage === "feel") {
		if (role === "extractor" || role === "reframer") return;
		throw configError("unknown_role", `${where}: "${FEEL_SCOPE}" has two roles, "${FEEL_ROLE}" and "${REFRAME_ROLE}"; "${key}" is not a route.`);
	}
	if (parts.length === 2 && stage === "setup" && role !== void 0 && isRole(role)) {
		if (setupRoles().includes(role)) return;
		throw configError("unknown_role", `${where}: project setup has no role "${role}". Roles: ${setupRoles().join(", ")}.`);
	}
	if (parts.length === 2 && stage !== void 0 && role !== void 0 && isStage(stage) && isRole(role)) {
		roleDef(stage, role);
		return;
	}
	throw configError("unknown_role", `${where}: "${key}" is not "<role>", "<stage>.<role>", "${SETUP_SCOPE}.<role>", "${FEEL_SCOPE}.${FEEL_ROLE}" or "${FEEL_SCOPE}.${REFRAME_ROLE}".`);
}
/**
* The copy-stage route a setup role falls back to when the shared layer
* routes neither `setup.<role>` nor a bare `<role>`. Only the reviewer has
* one: a project that reviews its copy has said who reviews, and the setup
* reviewer reads the same kind of thing (docs/design/bungo-design.md D-23).
* It is a key of the project's own routing, never a model.
*/
const SETUP_ROUTE_FALLBACK = { reviewer: "copy.reviewer" };
/**
* A setup role's route and the key of the shared layer's `routing` it came
* from: `setup.<role>` first, then `<role>`, then the role's copy-stage
* fallback, if it has one. A placeholder is skipped. Undefined when none is set.
*/
function setupRouteChoice(shared, role) {
	const fallback = SETUP_ROUTE_FALLBACK[role];
	const keys = [
		`${SETUP_SCOPE}.${role}`,
		role,
		...fallback !== void 0 ? [fallback] : []
	];
	for (const key of keys) {
		const spec = shared.routing?.[key];
		if (spec === void 0 || isPlaceholderRoute(spec)) continue;
		return {
			route: {
				kind: spec.kind,
				model: spec.model,
				effort: spec.effort,
				...spec.permission_mode !== void 0 ? { permission_mode: spec.permission_mode } : {}
			},
			key
		};
	}
}
/**
* The project's review-round cap: the latest layer that sets one wins.
* Undefined when no layer does; there is no fallback.
*/
function reviewLoopCap(layers) {
	let cap;
	for (const layer of layers) {
		if (layer.review_loop === void 0) continue;
		cap = {
			max_rounds: layer.review_loop.max_rounds,
			from: {
				layer: layer.layer,
				layer_id: layer.id,
				scope: "review_loop"
			}
		};
	}
	return cap;
}
/**
* What the fill step may spend: the latest layer that sets it wins.
* Undefined when no layer does; there is no fallback.
*/
function fillCaps(layers) {
	let caps;
	for (const layer of layers) {
		if (layer.fill === void 0) continue;
		caps = {
			max_attempts: layer.fill.max_attempts,
			max_gaps: layer.fill.max_gaps,
			from: {
				layer: layer.layer,
				layer_id: layer.id,
				scope: "fill"
			}
		};
	}
	return caps;
}
/**
* The genre that applies: the one named by the latest layer that names one,
* as the latest layer that declares it describes it. Null when no layer
* names a genre. A named genre that no layer declares is a config error:
* bungo has no genre list of its own to look it up in.
*/
function resolveGenre(layers) {
	let chosen;
	for (const layer of layers) if (layer.genre !== void 0) chosen = {
		id: layer.genre,
		by: {
			layer: layer.layer,
			layer_id: layer.id,
			scope: "genre"
		}
	};
	if (!chosen) return null;
	let found;
	for (const layer of layers) {
		const def = layer.genres?.[chosen.id];
		if (def) found = {
			def,
			from: {
				layer: layer.layer,
				layer_id: layer.id,
				scope: `genres.${chosen.id}`
			}
		};
	}
	if (!found) {
		const declared = [...new Set(layers.flatMap((l) => Object.keys(l.genres ?? {})))];
		throw configError("unknown_genre", `${chosen.by.layer}:${chosen.by.layer_id} names genre "${chosen.id}", which no rules layer declares under "genres". Declared: ${declared.join(", ") || "none"}.`);
	}
	return {
		id: chosen.id,
		...found.def.kind !== void 0 ? { kind: found.def.kind } : {},
		...found.def.description !== void 0 ? { description: found.def.description } : {},
		skills: found.def.skills ?? {},
		modules: found.def.modules ?? {},
		from: found.from,
		chosen_by: chosen.by
	};
}
/**
* Which optional modules run. Every module is off unless a layer switches
* it. The project's layers apply first (shared, brand, series), then the
* genre, then the story's own layer and the invocation: the more specific
* setting wins, so a genre can rule a module out for everything written in
* it and one story can still say otherwise.
*/
function resolveModules(layers, genre = resolveGenre(layers)) {
	const switches = modulesOff();
	const from = Object.fromEntries(MODULES.map((m) => [m, "off by default"]));
	const apply = (set, source) => {
		for (const id of MODULES) {
			const value = set?.[id];
			if (value === void 0) continue;
			switches[id] = value;
			from[id] = source;
		}
	};
	const specific = (layer) => layer.layer === "story" || layer.layer === "invocation";
	for (const layer of layers.filter((l) => !specific(l))) apply(layer.modules, `${layer.layer}:${layer.id}`);
	if (genre) apply(genre.modules, `genre ${genre.id}`);
	for (const layer of layers.filter(specific)) apply(layer.modules, `${layer.layer}:${layer.id}`);
	return {
		switches,
		from
	};
}
/** What the story's own layer says the piece is about and is written from. */
function storyBrief(layers) {
	const story = layers.find((l) => l.layer === "story");
	return {
		topic: story?.topic ?? null,
		material: story?.material ?? []
	};
}
/**
* How many reactions make a principles update due: the latest layer that
* sets it wins. Undefined when no layer does; there is no fallback.
*/
function compoundingThreshold(layers) {
	let threshold;
	for (const layer of layers) if (layer.compounding !== void 0) threshold = layer.compounding.reactions_before_update;
	return threshold;
}
function checkOrder(layers) {
	let last = -1;
	for (const layer of layers) {
		const at = LAYER_KINDS.indexOf(layer.layer);
		if (at <= last) throw configError("layer_order", `Layers must be given once each, in the order ${LAYER_KINDS.join(" -> ")}; got "${layer.layer}" out of order.`);
		last = at;
	}
}
function composeRules(layers, stage, role, locked = {}) {
	roleDef(stage, role);
	return {
		stage,
		role,
		...composeScoped(layers, locked, {
			stage,
			role
		})
	};
}
/**
* Composition for the extractor of `bungo feel`. It belongs to no stage, so
* only what the layers and the genre say for every role applies to it, and
* it writes no copy: of those skills it is given the ones on the persona
* axis, which say how to talk to the person. Its route is "extractor" or
* "feel.extractor"; there is no fallback.
*/
function composeFeel(layers, locked = {}) {
	const { added_gates: _unused, ...composed } = composeScoped(layers, locked, {
		stage: null,
		role: FEEL_ROLE,
		keep: (axis) => axis === "persona"
	});
	return {
		role: FEEL_ROLE,
		...composed
	};
}
/** The keys the reframer's route is looked up by, in order: its own, then the extractor's. */
const REFRAME_ROUTE_KEYS = [
	`${FEEL_SCOPE}.${REFRAME_ROLE}`,
	REFRAME_ROLE,
	`${FEEL_SCOPE}.${FEEL_ROLE}`,
	FEEL_ROLE
];
/** The routing key a role's route came from, as composition reads the layers: the last one set wins. */
function routeKeyOf(layers, role) {
	let found;
	for (const layer of layers) for (const key of [role, `${FEEL_SCOPE}.${role}`]) {
		const spec = layer.routing?.[key];
		if (spec !== void 0 && !isPlaceholderRoute(spec)) found = key;
	}
	return found;
}
/**
* Composition for the reframer of `bungo reframe` and `bungo feel`. Like the
* extractor it belongs to no stage, writes no copy and is given only the
* persona skills. Its route is its own ("feel.reframer" or "reframer"); on
* demand (`bungo reframe`), a project that routes neither has it read by the
* extractor's route ("feel.extractor" or "extractor"), and `route_key` says
* which key it was. With `fallback: false` (the run after `bungo feel`) only
* its own route counts.
* With none of them set it has no route and is not dispatched (rule 9).
*/
function composeReframer(layers, locked = {}, options = {}) {
	const { added_gates: _unused, ...own } = composeScoped(layers, locked, {
		stage: null,
		role: REFRAME_ROLE,
		keep: (axis) => axis === "persona"
	});
	if (own.route) return {
		role: REFRAME_ROLE,
		...own,
		route_key: routeKeyOf(layers, REFRAME_ROLE)
	};
	if (options.fallback === false) return {
		role: REFRAME_ROLE,
		...own
	};
	const extractor = composeFeel(layers, locked);
	if (extractor.route) {
		const { route_placeholder: _none, ...rest } = own;
		return {
			role: REFRAME_ROLE,
			...rest,
			route: extractor.route,
			route_key: routeKeyOf(layers, FEEL_ROLE)
		};
	}
	return {
		role: REFRAME_ROLE,
		...own,
		...own.route_placeholder === void 0 && extractor.route_placeholder !== void 0 ? { route_placeholder: extractor.route_placeholder } : {}
	};
}
function composeScoped(layers, locked, target) {
	const { stage, role } = target;
	const scope = stage ?? "feel";
	checkOrder(layers);
	const genre = resolveGenre(layers);
	const skills = /* @__PURE__ */ new Map();
	const removed = [];
	const hardRules = /* @__PURE__ */ new Map();
	const addedGates = [];
	let route;
	let placeholder;
	const applyScope = (scope, from) => {
		if (!scope) return;
		for (const axis of AXES) for (const ref of scope.skills?.[axis] ?? []) {
			const id = refId(ref);
			const pinned = typeof ref === "string" ? void 0 : ref.digest;
			const lockInfo = locked[id];
			if (lockInfo && lockInfo.axis !== axis) throw configError("skill_axis_conflict", `Skill "${id}" is listed under "${axis}" in ${from.layer}:${from.layer_id} but the lock says "${lockInfo.axis}".`);
			if (lockInfo && pinned !== void 0 && pinned !== lockInfo.tree_sha256) throw configError("skill_digest_conflict", `Skill "${id}" is pinned to ${pinned} in ${from.layer}:${from.layer_id} but the lock has ${lockInfo.tree_sha256}.`);
			const existing = skills.get(id);
			if (!existing) {
				skills.set(id, {
					id,
					axis,
					...pinned !== void 0 ? { pinned } : {},
					provenance: [from]
				});
				continue;
			}
			if (existing.axis !== axis) throw configError("skill_axis_conflict", `Skill "${id}" is listed under both "${existing.axis}" and "${axis}".`);
			if (pinned !== void 0 && existing.pinned !== void 0 && existing.pinned !== pinned) throw configError("skill_digest_conflict", `Skill "${id}" appears with two digests (${existing.pinned} and ${pinned}). bungo does not pick one.`);
			if (pinned !== void 0) existing.pinned = pinned;
			existing.provenance.push(from);
		}
		for (const removal of scope.skills_remove ?? []) {
			const lockInfo = locked[removal.id];
			if (lockInfo && !lockInfo.removable) throw configError("skill_not_removable", `Skill "${removal.id}" is marked not removable; ${from.layer}:${from.layer_id} cannot remove it.`);
			const applied = skills.delete(removal.id);
			removed.push({
				id: removal.id,
				reason: removal.reason,
				by: from,
				applied
			});
		}
	};
	for (const layer of layers) {
		const base = {
			layer: layer.layer,
			layer_id: layer.id,
			scope: "base"
		};
		applyScope(layer, base);
		if (genre && genre.from.layer === layer.layer && genre.from.layer_id === layer.id) applyScope({ skills: genre.skills }, genre.from);
		if (stage !== null) {
			const stageRules = layer.stages?.[stage];
			applyScope(stageRules, {
				...base,
				scope: `stages.${stage}`
			});
			applyScope(stageRules?.roles?.[role], {
				...base,
				scope: `stages.${stage}.roles.${role}`
			});
		}
		for (const rule of layer.hard_rules ?? []) {
			const existing = hardRules.get(rule.id);
			if (existing && existing.text !== rule.text) throw configError("hard_rule_conflict", `Hard rule "${rule.id}" is defined twice with different text (${existing.from.layer}:${existing.from.layer_id} and ${layer.layer}:${layer.id}). Hard rules can be added, not replaced.`);
			if (!existing) hardRules.set(rule.id, {
				...rule,
				from: base
			});
		}
		for (const gate of stage !== null ? layer.required_gates?.[stage] ?? [] : []) {
			if (gate === "independent-review") continue;
			if (!addedGates.includes(gate)) addedGates.push(gate);
		}
		for (const key of [role, `${scope}.${role}`]) {
			const spec = layer.routing?.[key];
			if (spec === void 0) continue;
			if (isPlaceholderRoute(spec)) {
				placeholder = `"${key}" in ${layer.layer}:${layer.id}`;
				continue;
			}
			placeholder = void 0;
			route = {
				kind: spec.kind,
				model: spec.model,
				effort: spec.effort,
				...spec.permission_mode !== void 0 ? { permission_mode: spec.permission_mode } : {},
				from: {
					...base,
					scope: "routing"
				}
			};
		}
	}
	const keep = target.keep;
	const composed = [...skills.values()].filter((s) => keep === void 0 || keep(s.axis));
	const sha256 = digestJson({
		skills: composed.map((s) => ({
			id: s.id,
			axis: s.axis,
			digest: locked[s.id]?.tree_sha256 ?? s.pinned ?? null
		})),
		hard_rules: [...hardRules.values()].map((r) => ({
			id: r.id,
			text: r.text
		})),
		added_gates: addedGates
	});
	return {
		skills: composed,
		removed,
		hard_rules: [...hardRules.values()],
		added_gates: addedGates,
		...route ? { route } : {},
		...!route && placeholder !== void 0 ? { route_placeholder: placeholder } : {},
		sha256
	};
}
/**
* The technique principles a story's layers offer, outside in, each once,
* with every layer that lists it. Nothing here composes them.
*/
function offeredTechniques(layers) {
	const out = /* @__PURE__ */ new Map();
	for (const layer of layers) for (const skill of layer.techniques ?? []) out.set(skill, [...out.get(skill) ?? [], `${layer.layer}:${layer.id}`]);
	return [...out.entries()].map(([skill, offered_by]) => ({
		skill,
		offered_by
	}));
}
/**
* The layer a person's pick of technique principles becomes for the write
* and review steps of a draft round: it adds the picked skills on the
* principles axis for the writer and the reviewer of the copy stage, and
* nothing else. The brief, fill and re-check steps are not given it.
*/
function techniqueLayer(choiceId, skills) {
	return {
		schema: "bungo-layer/v1",
		layer: "invocation",
		id: `technique-pick:${choiceId}`,
		stages: { copy: { roles: {
			writer: { skills: { principles: [...skills] } },
			reviewer: { skills: { principles: [...skills] } }
		} } }
	};
}
/** Human gates configuration added to a stage, across all layers. */
function addedGatesFor(layers, stage) {
	const out = [];
	for (const layer of layers) for (const gate of layer.required_gates?.[stage] ?? []) if (gate !== "independent-review" && !out.includes(gate)) out.push(gate);
	return out;
}
/** Turn `--with axis=id` flags into the invocation layer. */
function invocationLayer(flags, stage, role) {
	if (flags.length === 0) return null;
	const skills = {};
	for (const flag of flags) {
		const at = flag.indexOf("=");
		const axis = at === -1 ? "" : flag.slice(0, at);
		const id = at === -1 ? "" : flag.slice(at + 1);
		if (!AXES.includes(axis) || id === "") throw configError("invalid_with", `--with expects <axis>=<skill id> with axis one of ${AXES.join(", ")}; got "${flag}".`);
		(skills[axis] ??= []).push(id);
	}
	return {
		schema: "bungo-layer/v1",
		layer: "invocation",
		id: "cli",
		stages: { [stage]: { roles: { [role]: { skills } } } }
	};
}
// src/core/picks.ts
function contentPick(text) {
	return {
		text,
		matched_by: "content"
	};
}
/** Trimmed, with every run of whitespace read as one space. */
function normalizeItemText(text) {
	return text.replace(/\s+/g, " ").trim();
}
/**
* Which item a text names. `items` holds each item's text, or null for an
* item that cannot be picked; an item is found when its text and the given
* one are equal once normalized. Two or more items with that text are
* ambiguous: nothing tells them apart, so neither is picked.
*/
function matchItemText(items, supplied) {
	const wanted = normalizeItemText(supplied);
	if (wanted === "") return { kind: "none" };
	const indexes = items.flatMap((text, i) => text !== null && normalizeItemText(text) === wanted ? [i] : []);
	if (indexes.length === 0) return { kind: "none" };
	if (indexes.length > 1) return {
		kind: "ambiguous",
		indexes
	};
	return {
		kind: "match",
		index: indexes[0]
	};
}
/**
* An item named together with the person's words for it: "<item text>=<their
* words>". An item's text or their words may hold "=" themselves, so every
* "=" is tried as the divider, and the one whose left side is an item's text
* is taken. When more than one divider names an item, or the one that does
* names two, it is ambiguous. Their words are returned as given.
*/
function matchEditText(items, supplied) {
	const found = [];
	let at = supplied.indexOf("=");
	if (at === -1) return { kind: "no_words" };
	while (at !== -1) {
		const match = matchItemText(items, supplied.slice(0, at));
		if (match.kind === "ambiguous") return match;
		if (match.kind === "match") found.push({
			index: match.index,
			words: supplied.slice(at + 1)
		});
		at = supplied.indexOf("=", at + 1);
	}
	if (found.length === 0) return { kind: "none" };
	if (found.length > 1) return {
		kind: "ambiguous",
		indexes: found.map((f) => f.index)
	};
	const only = found[0];
	if (only.words.trim() === "") return { kind: "no_words" };
	return {
		kind: "match",
		...only
	};
}
// src/core/axislint.ts
/**
* Axis lint for a voice (style) skill.
*
* A voice file says how to speak. Sentences that read like rules (pass/fail
* conditions, ordering, layout, model routing) belong on the principles or
* route axis. This lint only flags such sentences. A flag blocks composition
* while it is unresolved; the person resolves it by moving the sentence or by
* deciding "this sentence stays", which is recorded so the same sentence is
* not flagged again.
*
* Contradictions between a voice and the principles or route skills need a
* reader's judgement. They are not detected here: an independent reviewer
* looks for them in the `voice-check` setup task (see setup.ts).
*/
/** Words that usually mark a rule rather than a description of how to speak. */
const DEFAULT_RULE_TERMS = [
	"先放",
	"必須",
	"不得",
	"最多",
	"順序",
	"位置",
	"must",
	"must not",
	"never",
	"always",
	"at most",
	"at least",
	"required",
	"in this order"
];
/** Ordering rules written as "put/place/comes ... first". */
const ORDERING = /\b(?:put|puts|place|places|go|goes|come|comes)\b[^.。]*\bfirst\b/i;
/** Model names are routing, which never belongs in a voice. */
const MODEL_NAME = /\b(?:claude|opus|sonnet|haiku|gpt|gemini|grok|codex)[\w.[\]-]*/i;
function normalize(sentence) {
	return sentence.replace(/\s+/g, " ").trim();
}
function isWordChar(char) {
	return char !== void 0 && /[A-Za-z0-9]/.test(char);
}
function matches(sentence, term) {
	const hay = sentence.toLowerCase();
	const needle = term.toLowerCase();
	let from = 0;
	for (;;) {
		const at = hay.indexOf(needle, from);
		if (at === -1) return false;
		if (!/^[\x20-\x7e]+$/.test(needle) || !isWordChar(hay[at - 1]) && !isWordChar(hay[at + needle.length])) return true;
		from = at + 1;
	}
}
function lintVoice(skill, files, waivers, extraTerms = []) {
	const terms = [...DEFAULT_RULE_TERMS, ...extraTerms];
	const waived = new Set(waivers.filter((w) => w.skill === skill).map((w) => w.sentence_sha256));
	const flags = [];
	for (const file of files) {
		let inFence = false;
		let inFrontmatter = false;
		const lines = file.text.split(/\r?\n/);
		for (const [index, raw] of lines.entries()) {
			const trimmed = raw.trim();
			if (index === 0 && trimmed === "---") {
				inFrontmatter = true;
				continue;
			}
			if (inFrontmatter) {
				if (trimmed === "---") inFrontmatter = false;
				continue;
			}
			if (trimmed.startsWith("```")) {
				inFence = !inFence;
				continue;
			}
			if (inFence || trimmed === "" || trimmed.startsWith("#")) continue;
			const body = trimmed.replace(/^(?:[-*+]|\d+[.)])\s+/, "").replace(/^>\s*/, "");
			for (const part of body.split(/(?<=[。！？!?])\s*|(?<=\.)\s+/)) {
				const sentence = normalize(part);
				if (sentence === "") continue;
				const matched = terms.filter((term) => matches(sentence, term));
				if (ORDERING.test(sentence)) matched.push("ordering (… first)");
				const model = MODEL_NAME.exec(sentence);
				if (model) matched.push(`model name "${model[0]}"`);
				if (matched.length === 0) continue;
				const digest = sha256(sentence);
				flags.push({
					file: file.path,
					line: index + 1,
					sentence,
					sentence_sha256: digest,
					matched,
					resolved: waived.has(digest)
				});
			}
		}
	}
	return flags;
}
function unresolved(flags) {
	return flags.filter((f) => !f.resolved);
}
/** The `axis:` value in a markdown frontmatter block, when there is one. */
function frontmatterAxis(text) {
	const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
	if (!block || block[1] === void 0) return null;
	return /^\s*axis:\s*["']?([A-Za-z-]+)["']?\s*$/m.exec(block[1])?.[1] ?? null;
}
// src/core/brief.ts
const BRIEF_FILE = "brief.json";
/** How much a brief may hold. It is read before the drafts, so it stays short. */
const BRIEF_BOUNDS = {
	knows: {
		min: 1,
		max: 6
	},
	takeaways: {
		min: 1,
		max: 5
	},
	claims: { max: 24 }
};
const BRIEF_SHAPE = "{\"reader\":{\"who\":\"<who reads this piece, concretely>\",\"knows\":[\"<one thing they already know>\"],\"takeaways\":[\"<one concrete thing they should walk away with>\"],\"basis\":\"<two or three short sentences: which part of the card is the goal's and which is your reading>\"},\"claims\":[{\"id\":\"c1\",\"claim\":\"<a fact, stance or term about the subject the copy is likely to state, in one line; never the goal>\",\"who\":\"<whose it is in the material (a person, a source, a file), or null; never the goal>\",\"status\":\"explained|gap\",\"material\":\"<explained only: the material input the passage is in>\",\"quote\":\"<explained only: the words in that file that say how it works or give the example, copied exactly>\",\"missing\":\"<gap only: what the material does not say: how it works, an example, the evidence>\",\"get\":\"<gap only: what someone would have to go and get>\",\"looked_in\":[\"<the material inputs you looked in>\"]}]}";
/**
* Words that name the goal in a claim's `who`. A claim the brief attributes
* to the goal is the goal turned into a claim: it is rejected (see
* `goalClaimProblems`). English and Chinese only; see the limits there.
*/
const GOAL_WORDS = /\bgoals?\b|目標|目标/i;
/** A goal answer shorter than this, without whitespace, is not looked for in a claim: too short to tell a restatement. */
const GOAL_ECHO = 8;
function isRecord$5(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function nonEmpty$5(value) {
	return typeof value === "string" && value.trim() !== "";
}
function lineProblems(raw, at, max) {
	if (!nonEmpty$5(raw)) return [`${at} is required`];
	return raw.length > max ? [tooLong(at, raw.length, max, "the brief is short")] : [];
}
function listProblems(raw, at, bounds, max) {
	if (!Array.isArray(raw) || raw.length < bounds.min || raw.length > bounds.max) return [`${at} must be a list of ${bounds.min} to ${bounds.max} short lines${Array.isArray(raw) ? `; it holds ${raw.length}` : ""}`];
	return raw.flatMap((item, i) => lineProblems(item, `${at}[${i}]`, max));
}
/**
* A claim that is the goal. The goal says what the piece should do for its
* reader; the material check lists what the copy may say about the subject.
* A goal listed as a claim has no passage in the material, becomes a gap, and
* is then left out of the piece: the very thing the person asked for is what
* the writer is told to drop. So such a claim is rejected, and the agent is
* told why, before anything is written from it.
*
* Two signs, both checked by the host:
*   - `who` names the goal ("the person's goal", "inferred from the goal");
*   - the claim holds one of the goal's answers word for word (spacing and
*     case aside), or the claim is part of one.
*
* Limits: the first sign reads English ("goal") and Chinese (目標, 目标)
* only; a `who` that names the person without the word, or the goal in
* another language, passes. The second catches a copy, not a paraphrase or a
* translation. Both are backed by the prompt, which says what does not go
* into the material check.
*/
function goalClaimProblems(claim, at, goal) {
	const problems = [];
	const who = claim["who"];
	if (typeof who === "string" && GOAL_WORDS.test(who)) problems.push(`${at}.who is "${who}": a claim attributed to the goal is the goal, not a claim about the subject. The goal is what the piece should do for its reader and is already in the reader card; leave it out of claims. List only what the copy may say about the subject, and say whose it is in the material.`);
	const text = claim["claim"];
	if (goal !== null && typeof text === "string") {
		const said = tight(text).toLowerCase();
		for (const [key, answer] of Object.entries(goal)) {
			const words = tight(answer).toLowerCase();
			if (words.length < GOAL_ECHO) continue;
			if (said.includes(words) || said.length >= GOAL_ECHO && words.includes(said)) {
				problems.push(`${at}.claim restates the goal's answer "${key}": the goal is the effect on the reader, never a claim needing a source. Leave it out of claims.`);
				break;
			}
		}
	}
	return problems;
}
/**
* The structure of a brief. Whether a cited passage is really in the
* material is not decided here: the host looks it up afterwards, and a
* passage it cannot find turns the claim into a gap (see `checkBrief`).
*/
function validateBrief(raw, expected) {
	if (!isRecord$5(raw)) return [`${BRIEF_FILE} is not a JSON object`];
	const problems = [];
	problems.push(...schemaProblems(raw, "bungo-brief/v1"));
	problems.push(...goalRefProblems(raw, expected.goalId));
	const reader = raw["reader"];
	if (!isRecord$5(reader)) problems.push("reader needs who, knows, takeaways and basis");
	else {
		problems.push(...lineProblems(reader["who"], "reader.who", 400));
		problems.push(...listProblems(reader["knows"], "reader.knows", BRIEF_BOUNDS.knows, 400));
		problems.push(...listProblems(reader["takeaways"], "reader.takeaways", BRIEF_BOUNDS.takeaways, 400));
		problems.push(...lineProblems(reader["basis"], "reader.basis", 400));
	}
	const claims = raw["claims"];
	if (!Array.isArray(claims)) problems.push("claims must be a list (empty when the piece leans on no stance or term)");
	else if (claims.length > BRIEF_BOUNDS.claims.max) problems.push(`claims holds ${claims.length}, more than ${BRIEF_BOUNDS.claims.max}; keep to what the piece is likely to use`);
	const known = expected.materialNames.map((name) => ({ name }));
	const ids = /* @__PURE__ */ new Set();
	for (const [i, claim] of (Array.isArray(claims) ? claims : []).entries()) {
		const at = `claims[${i}]`;
		if (!isRecord$5(claim)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		const id = claim["id"];
		if (typeof id !== "string" || !ITEM_ID.test(id)) problems.push(`${at} needs a short id of lowercase letters, digits and "-", at most 24 characters`);
		else if (ids.has(id)) problems.push(`${at}: id "${id}" is used twice`);
		else ids.add(id);
		problems.push(...lineProblems(claim["claim"], `${at}.claim`, 400));
		if (claim["who"] !== null && claim["who"] !== void 0 && !nonEmpty$5(claim["who"])) problems.push(`${at}.who is whose stance it is, or null`);
		problems.push(...goalClaimProblems(claim, at, expected.goal ?? null));
		const looked = claim["looked_in"];
		const lookedIn = Array.isArray(looked) ? looked : [];
		if (looked !== void 0 && !Array.isArray(looked)) problems.push(`${at}.looked_in must be a list of material inputs`);
		for (const name of lookedIn) if (typeof name !== "string" || !materialNamed(known, name)) problems.push(`${at}.looked_in names "${String(name)}", which is not part of the material`);
		if (claim["status"] === "explained") {
			if (!nonEmpty$5(claim["material"]) || !nonEmpty$5(claim["quote"])) problems.push(`${at} is marked explained and needs material and quote: the file and the words in it`);
		} else if (claim["status"] === "gap") {
			problems.push(...lineProblems(claim["missing"], `${at}.missing`, 400));
			problems.push(...lineProblems(claim["get"], `${at}.get`, 400));
			if (known.length > 0 && lookedIn.length === 0) problems.push(`${at} is a gap and needs looked_in: the material inputs you looked in`);
		} else problems.push(`${at}.status must be explained or gap`);
	}
	for (const where of abolishedKeys(raw)) problems.push(`${where}: fixed copy and hook types are abolished`);
	return problems;
}
function strings(raw) {
	return (Array.isArray(raw) ? raw : []).filter((item) => typeof item === "string");
}
/** The reader card of a validated brief. */
function readerOf(raw) {
	const reader = isRecord$5(raw) && isRecord$5(raw["reader"]) ? raw["reader"] : {};
	return {
		who: nonEmpty$5(reader["who"]) ? reader["who"] : "",
		knows: strings(reader["knows"]),
		takeaways: strings(reader["takeaways"]),
		basis: nonEmpty$5(reader["basis"]) ? reader["basis"] : ""
	};
}
/** The claims of a validated brief, as the agent reported them. */
function claimsOf(raw) {
	return (isRecord$5(raw) && Array.isArray(raw["claims"]) ? raw["claims"] : []).filter(isRecord$5).map((claim) => ({
		id: String(claim["id"]),
		claim: String(claim["claim"]),
		who: nonEmpty$5(claim["who"]) ? claim["who"] : null,
		status: claim["status"] === "explained" ? "explained" : "gap",
		...typeof claim["material"] === "string" ? { material: claim["material"] } : {},
		...typeof claim["quote"] === "string" ? { quote: claim["quote"] } : {},
		...typeof claim["missing"] === "string" ? { missing: claim["missing"] } : {},
		...typeof claim["get"] === "string" ? { get: claim["get"] } : {},
		looked_in: strings(claim["looked_in"])
	}));
}
/**
* Check every claim the brief calls explained against the host's own copy of
* the material. The agent's word that the material explains something is not
* enough: a passage the host cannot find in the named file explains nothing,
* and its claim is a gap like one that never had a passage.
*/
function checkBrief(claims, materials) {
	const named = (name) => materialNamed(materials, name)?.name ?? name;
	return claims.map((claim) => {
		const base = {
			id: claim.id,
			claim: claim.claim,
			who: claim.who,
			looked_in: [...new Set(claim.looked_in.map(named))]
		};
		if (claim.status !== "explained") return {
			...base,
			status: "gap",
			why: "brief",
			...claim.missing !== void 0 ? { missing: claim.missing } : {},
			...claim.get !== void 0 ? { get: claim.get } : {}
		};
		const cited = {
			...claim.material !== void 0 ? { material: claim.material } : {},
			...claim.quote !== void 0 ? { quote: claim.quote } : {}
		};
		const file = materialNamed(materials, claim.material ?? "");
		if (!file) return {
			...base,
			...cited,
			status: "gap",
			why: "unknown_material"
		};
		const inFile = {
			...base,
			...cited,
			material: file.name,
			status: "gap"
		};
		if (file.kind === "prior-draft") return {
			...inFile,
			why: "prior_draft"
		};
		if (file.kind === "base-draft") return {
			...inFile,
			why: "base_draft"
		};
		if (quoteLength(claim.quote ?? "") < 6) return {
			...inFile,
			why: "quote_too_short"
		};
		if (!quotedInMaterial(file.text, claim.quote ?? "")) return {
			...inFile,
			why: "quote_not_found"
		};
		return {
			...base,
			...cited,
			status: "explained",
			material: file.name,
			looked_in: [.../* @__PURE__ */ new Set([...base.looked_in, file.name])]
		};
	});
}
/** What a gap is missing, in words a person reads. */
function gapReason(claim) {
	switch (claim.why) {
		case "quote_not_found": return `the passage cited for it is not in ${claim.material ?? "the material"}: "${claim.quote ?? ""}"`;
		case "unknown_material": return `the passage cited for it is in "${claim.material ?? ""}", which is not part of the material`;
		case "quote_too_short": return `the passage cited for it is too short to explain anything: "${claim.quote ?? ""}"`;
		case "prior_draft": return `the passage cited for it is in ${claim.material ?? "an earlier draft"}, an earlier draft of this piece, which is not evidence about the subject`;
		case "base_draft": return `the passage cited for it is in ${claim.material ?? "the base draft"}, the base draft this piece is rewritten from, which is the piece's own text and not evidence about the subject`;
		default: return claim.missing ?? "the material names it and does not explain it";
	}
}
function briefView(brief, round) {
	return {
		schema: "bungo-brief-checked/v1",
		round,
		reader: brief.reader,
		claims: brief.claims,
		note: "The reader card was written by an agent from the person's goal and the material. It is not the person's words; they see it next to the drafts. Every claim marked explained was looked up by the host in its own copy of the material. A gap is something the material names and does not explain; nothing was looked up to fill it."
	};
}
/**
* The rule every writer of a round is given. It is about what may be said at
* all, not about how it is said: how a piece explains something well is the
* project's principle skills' to say.
*/
const EXPLAIN_OR_LEAVE_OUT = {
	id: "explain-or-leave-out",
	text: "Do not name a stance, a term or someone's position unless the copy also says, concretely, how it works or gives the example, and that explanation is in what you were given (the material, and the research when there is one). What you were given only names, leave out: that is every gap listed above and anything else you cannot find an explanation for. Never make the explanation up."
};
const GAINS = [
	"yes",
	"partly",
	"no"
];
const TERM_PROBLEMS = ["unexplained", "not_in_material"];
const REVIEW_READER_SHAPE = "\"reader_value\":[{\"variant\":\"<variant id>\",\"paragraphs\":[{\"starts\":\"<the first words of one paragraph of the copy, copied exactly>\",\"gain\":\"yes|partly|no\",\"note\":\"<short: what the reader on the card gains from this paragraph, or what is missing>\"}],\"rejected\":[{\"starts\":\"<the first words of the paragraph it is in, copied exactly>\",\"term\":\"<the term, name or stance, copied exactly>\",\"why\":\"unexplained|not_in_material\",\"note\":\"<short>\"}]}]";
/**
* The part of a draft review that is about the reader: for every variant,
* paragraph by paragraph, what the reader gains, and the terms the copy uses
* and never explains. A paragraph and a term have to be in the variant as
* quoted, so what is printed as the draft's is the draft's.
*/
function validateReaderValue(raw, variants) {
	const items = raw["reader_value"];
	if (!Array.isArray(items)) return ["reader_value must be a list: one item per variant, saying paragraph by paragraph what the reader gains"];
	const problems = [];
	for (const item of items) if (isRecord$5(item) && !variants.some((v) => v.id === item["variant"])) problems.push(`reader_value on "${String(item["variant"])}", which is not one of the variants`);
	for (const variant of variants) {
		const mine = items.filter((item) => isRecord$5(item) && item["variant"] === variant.id);
		const hit = mine[0];
		if (!isRecord$5(hit)) {
			problems.push(`reader_value says nothing about variant "${variant.id}"`);
			continue;
		}
		if (mine.length > 1) problems.push(`reader_value speaks to variant "${variant.id}" twice`);
		const inVariant = (value, at, min) => {
			if (!nonEmpty$5(value)) return [`${at} is required, copied from the variant`];
			if (tight(value).length < min) return [`${at} is too short to name anything in the variant`];
			return quotedIn(variant.text, value) ? [] : [`${at} is not in variant "${variant.id}" as it is written; copy it exactly`];
		};
		const paragraphs = hit["paragraphs"];
		if (!Array.isArray(paragraphs) || paragraphs.length === 0) problems.push(`reader_value for variant "${variant.id}" needs paragraphs: every paragraph the reader reads`);
		for (const [i, paragraph] of (Array.isArray(paragraphs) ? paragraphs : []).entries()) {
			const at = `reader_value for variant "${variant.id}", paragraphs[${i}]`;
			if (!isRecord$5(paragraph)) {
				problems.push(`${at} is not an object`);
				continue;
			}
			problems.push(...inVariant(paragraph["starts"], `${at}.starts`, 2));
			if (!GAINS.includes(paragraph["gain"])) problems.push(`${at}.gain must be one of ${GAINS.join(", ")}`);
			if (!nonEmpty$5(paragraph["note"])) problems.push(`${at} needs a short note`);
			else if (paragraph["note"].length > 400) problems.push(tooLong(`${at}.note`, paragraph["note"].length, 400));
		}
		const rejected = hit["rejected"];
		if (!Array.isArray(rejected)) problems.push(`reader_value for variant "${variant.id}" needs rejected: the terms it uses and never explains (empty when there is none)`);
		for (const [i, term] of (Array.isArray(rejected) ? rejected : []).entries()) {
			const at = `reader_value for variant "${variant.id}", rejected[${i}]`;
			if (!isRecord$5(term)) {
				problems.push(`${at} is not an object`);
				continue;
			}
			problems.push(...inVariant(term["starts"], `${at}.starts`, 2));
			problems.push(...inVariant(term["term"], `${at}.term`, 1));
			if (!TERM_PROBLEMS.includes(term["why"])) problems.push(`${at}.why must be one of ${TERM_PROBLEMS.join(", ")}`);
			if (!nonEmpty$5(term["note"])) problems.push(`${at} needs a short note`);
			else if (term["note"].length > 400) problems.push(tooLong(`${at}.note`, term["note"].length, 400));
		}
	}
	return problems;
}
/** What a review says about the reader; empty for a review that was not asked. */
function readerValueOf(raw) {
	return (isRecord$5(raw) && Array.isArray(raw["reader_value"]) ? raw["reader_value"] : []).filter(isRecord$5).map((item) => ({
		variant: String(item["variant"]),
		paragraphs: (Array.isArray(item["paragraphs"]) ? item["paragraphs"] : []).filter(isRecord$5).map((p) => ({
			starts: String(p["starts"]),
			gain: p["gain"],
			note: String(p["note"])
		})),
		rejected: (Array.isArray(item["rejected"]) ? item["rejected"] : []).filter(isRecord$5).map((t) => ({
			starts: String(t["starts"]),
			term: String(t["term"]),
			why: t["why"] === "not_in_material" ? "not_in_material" : "unexplained",
			note: String(t["note"])
		}))
	}));
}
/** Why a term is rejected, in words a person reads. */
const TERM_PROBLEM_TEXT = {
	unexplained: "used, never explained",
	not_in_material: "explained, but the explanation is not in the material"
};
// src/core/fill.ts
/**
* The fill step: what bungo does about a gap, when a project switches the
* `fill` module on.
*
*   fill     an agent goes to the original sources for the gaps the brief
*            found, saves the text of each source as it retrieved it, and
*            records the passages that explain a gap: the exact words, the
*            source's address, where in the source they are, and the day they
*            were fetched. A gap it cannot fill comes back as unfilled, with
*            the reason. It writes no copy.
*   check    the host looks every passage up in the saved copy of its source.
*            A passage that is not there is rejected, and a gap left with no
*            passage stays a gap. The host does not open the sources itself.
*   attach   the host writes the passages that held into one material file of
*            the kind `fetched`, with where each came from, and attaches it
*            to the story.
*   recheck  another role, in a run of its own, says for each gap that got
*            passages whether the material now explains it, and quotes the
*            words; the host looks that quote up as it does for a brief.
*
* None of it is a gate and none of it asks the person anything. A gap that
* stays a gap is listed, and the writer leaves it out.
*/
const FILL_FILE = "fill.json";
const RECHECK_FILE = "recheck.json";
/** How much one fetch may hand in. */
const FILL_BOUNDS = {
	sources: { max: 24 },
	/** Passages for one gap. */
	passages: { max: 4 },
	/** Characters of one passage. */
	quote: { max: 4e3 }
};
/** The names a saved copy of a source may have in the candidate dir: flat files, no folders. */
function snapshotNames() {
	return Array.from({ length: FILL_BOUNDS.sources.max }, (_unused, i) => `source-${i + 1}.txt`);
}
/**
* What a source is, as far as checking goes: something read, or something
* played. A passage of a recording has to say when it starts.
*/
const SOURCE_KINDS = ["page", "recording"];
/**
* Why the agent could not fill a gap.
*   not_found      the source, or the passage in it, could not be found
*   no_access      it is there and could not be read: a paywall, a login, a block
*   no_transcript  a recording with no captions or transcript that could be got
*   editorial      the gap is a decision about the piece, not a fact a source holds
*   other          anything else; the note says what
*/
const UNFILLED_REASONS = [
	"not_found",
	"no_access",
	"no_transcript",
	"editorial",
	"other"
];
const FILL_SHAPE = "{\"sources\":[{\"id\":\"s1\",\"url\":\"<the address of the original source>\",\"title\":\"<its title>\",\"kind\":\"page|recording\",\"retrieved_at\":\"<YYYY-MM-DD: the day you fetched it>\",\"snapshot\":\"source-1.txt\"}],\"gaps\":[{\"id\":\"<gap id>\",\"status\":\"filled\",\"passages\":[{\"source\":\"s1\",\"quote\":\"<the exact words of the source, copied from the saved file>\",\"where\":\"<a recording: the time the passage starts at, like 3:31; a page: where on it>\"}]},{\"id\":\"<gap id>\",\"status\":\"unfilled\",\"why\":\"not_found|no_access|no_transcript|editorial|other\",\"note\":\"<short: what you tried, or whose decision it is>\"}]}";
const RECHECK_SHAPE = "{\"claims\":[{\"id\":\"<gap id>\",\"status\":\"explained|gap\",\"material\":\"<explained only: the material input the passage is in>\",\"quote\":\"<explained only: the words in that file that say how it works or give the example, copied exactly>\",\"missing\":\"<gap only: what the material still does not say>\",\"get\":\"<gap only: what someone would still have to go and get>\"}]}";
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A time in a recording: 3:31, 03:31 or 1:02:03. */
const TIMESTAMP = /(?:^|[^\d:])\d{1,3}:\d{2}(?::\d{2})?(?![\d:])/;
function isRecord$4(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function nonEmpty$4(value) {
	return typeof value === "string" && value.trim() !== "";
}
function isDay(value) {
	if (typeof value !== "string" || !DAY.test(value)) return false;
	const parsed = /* @__PURE__ */ new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
/** True for an address a person can open: http or https, with a host. */
function isSourceUrl(value) {
	if (typeof value !== "string" || /\s/.test(value)) return false;
	try {
		const url = new URL(value);
		return (url.protocol === "https:" || url.protocol === "http:") && url.hostname !== "";
	} catch {
		return false;
	}
}
/** The gaps of a checked brief, in its order, as the fill step is given them. */
function gapsToFill(claims) {
	return claims.filter((claim) => claim.status === "gap").map((claim) => ({
		id: claim.id,
		claim: claim.claim,
		who: claim.who,
		missing: gapReason(claim),
		get: claim.get !== void 0 && claim.get !== "" ? claim.get : null
	}));
}
/**
* The structure of what a fetch hands in. Whether a passage is really in the
* saved copy of its source is not decided here: the host looks it up
* afterwards, passage by passage (see `checkFill`).
*/
function validateFill(raw, expected) {
	if (!isRecord$4(raw)) return [`${FILL_FILE} is not a JSON object`];
	const problems = [];
	problems.push(...schemaProblems(raw, "bungo-fill/v1"));
	const allowed = snapshotNames();
	const sources = raw["sources"];
	if (!Array.isArray(sources)) problems.push("sources must be a list (empty when nothing could be fetched)");
	else if (sources.length > FILL_BOUNDS.sources.max) problems.push(`sources holds ${sources.length}, more than ${FILL_BOUNDS.sources.max}`);
	const kinds = /* @__PURE__ */ new Map();
	const snapshots = /* @__PURE__ */ new Set();
	for (const [i, source] of (Array.isArray(sources) ? sources : []).entries()) {
		const at = `sources[${i}]`;
		if (!isRecord$4(source)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		const id = source["id"];
		if (typeof id !== "string" || !ITEM_ID.test(id)) problems.push(`${at} needs a short id of lowercase letters, digits and "-", at most 24 characters`);
		else if (kinds.has(id)) problems.push(`${at}: id "${id}" is used twice`);
		else kinds.set(id, source["kind"]);
		if (!isSourceUrl(source["url"])) problems.push(`${at} needs url: the http(s) address of the original source`);
		if (!nonEmpty$4(source["title"])) problems.push(`${at} needs the title of the source`);
		else if (source["title"].length > 300) problems.push(tooLong(`${at}.title`, source["title"].length, 300));
		if (!SOURCE_KINDS.includes(source["kind"])) problems.push(`${at}.kind must be one of ${SOURCE_KINDS.join(", ")}`);
		if (!isDay(source["retrieved_at"])) problems.push(`${at} needs retrieved_at: the day it was fetched, as YYYY-MM-DD`);
		const snapshot = source["snapshot"];
		if (typeof snapshot !== "string" || !allowed.includes(snapshot)) problems.push(`${at} needs snapshot: the file the text of the source was saved to, named source-1.txt to source-${FILL_BOUNDS.sources.max}.txt`);
		else if (!expected.present.includes(snapshot)) problems.push(`${at} names ${snapshot}, which was not handed in`);
		else if (snapshots.has(snapshot)) problems.push(`${at}: ${snapshot} is named by two sources; save each source to its own file`);
		else snapshots.add(snapshot);
	}
	const gaps = raw["gaps"];
	if (!Array.isArray(gaps)) problems.push("gaps must be a list: one item per gap you were given");
	const answered = /* @__PURE__ */ new Set();
	for (const [i, gap] of (Array.isArray(gaps) ? gaps : []).entries()) {
		const at = `gaps[${i}]`;
		if (!isRecord$4(gap)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		const id = gap["id"];
		if (typeof id !== "string" || !expected.gapIds.includes(id)) {
			problems.push(`${at}: "${String(id)}" is not one of the gaps you were given`);
			continue;
		}
		if (answered.has(id)) problems.push(`${at}: gap "${id}" is answered twice`);
		answered.add(id);
		if (gap["status"] === "filled") {
			const passages = gap["passages"];
			if (!Array.isArray(passages) || passages.length === 0) {
				problems.push(`${at} ("${id}") is marked filled and carries no passage; a gap with nothing fetched is unfilled`);
				continue;
			}
			if (passages.length > FILL_BOUNDS.passages.max) problems.push(`${at} ("${id}") holds ${passages.length} passages, more than ${FILL_BOUNDS.passages.max}`);
			for (const [j, passage] of passages.entries()) {
				const where = `${at}.passages[${j}]`;
				if (!isRecord$4(passage)) {
					problems.push(`${where} is not an object`);
					continue;
				}
				const source = passage["source"];
				if (typeof source !== "string" || !kinds.has(source)) problems.push(`${where} needs source: the id of one of the sources, so the passage has an address`);
				if (!nonEmpty$4(passage["quote"])) problems.push(`${where} needs quote: the exact words of the source`);
				else if (passage["quote"].length > FILL_BOUNDS.quote.max) problems.push(tooLong(`${where}.quote`, passage["quote"].length, FILL_BOUNDS.quote.max));
				if (!nonEmpty$4(passage["where"])) problems.push(`${where} needs where: the place in the source the passage is at`);
				else if (passage["where"].length > 600) problems.push(tooLong(`${where}.where`, passage["where"].length, 600));
				else if (typeof source === "string" && kinds.get(source) === "recording" && !TIMESTAMP.test(passage["where"])) problems.push(`${where}: a passage of a recording needs the time it starts at in where, like 3:31`);
			}
		} else if (gap["status"] === "unfilled") {
			if (!UNFILLED_REASONS.includes(gap["why"])) problems.push(`${at} ("${id}").why must be one of ${UNFILLED_REASONS.join(", ")}`);
			if (!nonEmpty$4(gap["note"])) problems.push(`${at} ("${id}") needs a note: what you tried, or whose decision it is`);
			else if (gap["note"].length > 600) problems.push(tooLong(`${at} ("${id}").note`, gap["note"].length, 600));
		} else problems.push(`${at} ("${id}").status must be filled or unfilled`);
	}
	for (const id of expected.gapIds) if (!answered.has(id)) problems.push(`gap "${id}" is not answered; say filled or unfilled for every gap`);
	for (const where of abolishedKeys(raw)) problems.push(`${where}: fixed copy and hook types are abolished`);
	return problems;
}
function sourcesOf(raw, snapshots) {
	return (isRecord$4(raw) && Array.isArray(raw["sources"]) ? raw["sources"] : []).filter(isRecord$4).map((source) => ({
		id: String(source["id"]),
		url: String(source["url"]),
		title: String(source["title"]).trim(),
		kind: source["kind"] === "recording" ? "recording" : "page",
		retrieved_at: String(source["retrieved_at"]),
		snapshot: String(source["snapshot"]),
		snapshot_sha256: snapshots.find((s) => s.name === source["snapshot"])?.sha256 ?? ""
	}));
}
/**
* Check a validated fetch against the copies of the sources it saved. An
* agent's word that a source says something is not enough: a passage the
* host cannot find in the saved copy is rejected, and a gap left with no
* passage is a gap, whatever the agent called it.
*/
function checkFill(raw, snapshots, gaps) {
	const sources = sourcesOf(raw, snapshots);
	const answers = isRecord$4(raw) && Array.isArray(raw["gaps"]) ? raw["gaps"].filter(isRecord$4) : [];
	return gaps.map((gap) => {
		const base = {
			id: gap.id,
			claim: gap.claim,
			who: gap.who
		};
		const answer = answers.find((a) => a["id"] === gap.id);
		if (!answer) return {
			...base,
			status: "unfilled",
			passages: [],
			rejected: [],
			why: "no_result"
		};
		if (answer["status"] !== "filled") {
			const why = UNFILLED_REASONS.includes(answer["why"]) ? answer["why"] : "other";
			return {
				...base,
				status: "unfilled",
				passages: [],
				rejected: [],
				why,
				...nonEmpty$4(answer["note"]) ? { note: answer["note"].trim() } : {}
			};
		}
		const passages = [];
		const rejected = [];
		const seen = /* @__PURE__ */ new Set();
		for (const passage of (Array.isArray(answer["passages"]) ? answer["passages"] : []).filter(isRecord$4)) {
			const source = sources.find((s) => s.id === passage["source"]);
			const quote = typeof passage["quote"] === "string" ? passage["quote"] : "";
			if (!source) continue;
			const refuse = (why) => {
				rejected.push({
					url: source.url,
					snapshot: source.snapshot,
					quote: quote.trim(),
					why
				});
			};
			if (quoteLength(quote) < 6) {
				refuse("quote_too_short");
				continue;
			}
			const saved = snapshots.find((s) => s.name === source.snapshot);
			const span = saved ? findSpan(saved.text, quote) : null;
			if (!saved || !span) {
				refuse("quote_not_in_saved_copy");
				continue;
			}
			const words = saved.text.slice(span.start, span.end);
			const key = `${source.id}\0${tight(words)}`;
			if (seen.has(key)) continue;
			seen.add(key);
			passages.push({
				source,
				quote: words,
				where: String(passage["where"]).trim()
			});
		}
		return passages.length > 0 ? {
			...base,
			status: "filled",
			passages,
			rejected
		} : {
			...base,
			status: "unfilled",
			passages,
			rejected,
			why: "rejected"
		};
	});
}
/** The outcome of a gap nobody fetched for, with the host's reason. */
function unfetched(gap, why, note) {
	return {
		id: gap.id,
		claim: gap.claim,
		who: gap.who,
		status: "unfilled",
		passages: [],
		rejected: [],
		why,
		note
	};
}
/** Why a gap was not filled, in words a person reads. */
const UNFILLED_TEXT = {
	not_found: "not found",
	no_access: "could not be read (a paywall, a login or a block)",
	no_transcript: "a recording with no transcript",
	editorial: "a decision about the piece, not something a source holds",
	other: "not filled",
	rejected: "every passage handed in for it was rejected",
	not_attempted: "not attempted",
	no_result: "no usable result"
};
/** Why a passage was rejected, in words a person reads. */
const PASSAGE_PROBLEM_TEXT = {
	quote_not_in_saved_copy: "the words are not in the copy of the source the agent saved",
	quote_too_short: "too short to be found in one place"
};
/** The file name the fetched passages of a round are attached under. */
function fetchedName(round) {
	return `fetched-r${round}.md`;
}
/**
* The material file the host writes from the passages that held: one section
* per gap, each passage with its source, where in it, the day it was fetched
* and the saved copy it was found in. The passage itself is a quoted block,
* so a later step can cite it and the host can look the citation up. Returns
* null when no passage held: then there is nothing to attach.
*/
function renderFetched(about, outcomes) {
	const filled = outcomes.filter((o) => o.status === "filled" && o.passages.length > 0);
	if (filled.length === 0) return null;
	const lines = [
		`# Fetched material: story ${about.story}, draft round ${about.round}`,
		"",
		"An agent fetched these passages from the original sources, for things the material named and did not explain.",
		"Every quoted block below is in the copy of the source the agent saved at the time; the host looked each one up there.",
		"The host did not open the sources itself. Each passage carries its address so that a person can.",
		`Fetch run: ${about.run_id}`,
		""
	];
	for (const outcome of filled) {
		lines.push(`## ${outcome.id}: ${outcome.who !== null ? `${outcome.who}: ` : ""}${outcome.claim}`, "");
		for (const passage of outcome.passages) {
			const source = passage.source;
			lines.push(`- Source: ${source.title}`, `- Address: ${source.url}`, `- ${source.kind === "recording" ? "At" : "Where"}: ${passage.where}`, `- Fetched: ${source.retrieved_at}`, `- Saved copy: ${source.snapshot} (sha256 ${source.snapshot_sha256.slice(0, 12)})`, "", ...passage.quote.split("\n").map((line) => line.trim() === "" ? ">" : `> ${line}`), "");
		}
	}
	return `${lines.join("\n").replace(/\n+$/, "")}\n`;
}
/**
* The structure of a re-check: one answer per gap that got passages, and
* nothing else. Whether a cited passage is in the material is looked up by
* the host afterwards (see `applyRecheck`).
*/
function validateRecheck(raw, expected) {
	if (!isRecord$4(raw)) return [`${RECHECK_FILE} is not a JSON object`];
	const problems = [];
	problems.push(...schemaProblems(raw, "bungo-recheck/v1"));
	const claims = raw["claims"];
	if (!Array.isArray(claims)) problems.push("claims must be a list: one item per gap to re-check");
	const known = expected.materialNames.map((name) => ({ name }));
	const answered = /* @__PURE__ */ new Set();
	for (const [i, claim] of (Array.isArray(claims) ? claims : []).entries()) {
		const at = `claims[${i}]`;
		if (!isRecord$4(claim)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		const id = claim["id"];
		if (typeof id !== "string" || !expected.ids.includes(id)) {
			problems.push(`${at}: "${String(id)}" is not one of the gaps to re-check`);
			continue;
		}
		if (answered.has(id)) problems.push(`${at}: gap "${id}" is answered twice`);
		answered.add(id);
		if (claim["status"] === "explained") {
			if (!nonEmpty$4(claim["material"]) || !nonEmpty$4(claim["quote"])) problems.push(`${at} ("${id}") is marked explained and needs material and quote: the file and the words in it`);
			else if (!materialNamed(known, claim["material"])) problems.push(`${at} ("${id}") names "${claim["material"]}", which is not part of the material`);
		} else if (claim["status"] === "gap") {
			if (!nonEmpty$4(claim["missing"])) problems.push(`${at} ("${id}") is still a gap and needs missing: what is still not said`);
			else if (claim["missing"].length > 600) problems.push(tooLong(`${at} ("${id}").missing`, claim["missing"].length, 600));
			if (claim["get"] !== void 0 && claim["get"] !== null && !nonEmpty$4(claim["get"])) problems.push(`${at} ("${id}").get is what someone would still have to get, or left out`);
		} else problems.push(`${at} ("${id}").status must be explained or gap`);
	}
	for (const id of expected.ids) if (!answered.has(id)) problems.push(`gap "${id}" is not answered; say explained or gap`);
	for (const where of abolishedKeys(raw)) problems.push(`${where}: fixed copy and hook types are abolished`);
	return problems;
}
/**
* The material check of a round after the re-check: every claim the re-check
* speaks to takes its answer, looked up by the host in its own copy of the
* material like any claim of a brief; every other claim stays as it was.
*/
function applyRecheck(claims, raw, materials, fetched) {
	const answers = isRecord$4(raw) && Array.isArray(raw["claims"]) ? raw["claims"].filter(isRecord$4) : [];
	return claims.map((claim) => {
		const answer = answers.find((a) => a["id"] === claim.id);
		if (!answer || claim.status !== "gap") return claim;
		const lookedIn = [.../* @__PURE__ */ new Set([...claim.looked_in, fetched])];
		return checkBrief([answer["status"] === "explained" ? {
			id: claim.id,
			claim: claim.claim,
			who: claim.who,
			status: "explained",
			material: String(answer["material"]),
			quote: String(answer["quote"]),
			looked_in: lookedIn
		} : {
			id: claim.id,
			claim: claim.claim,
			who: claim.who,
			status: "gap",
			missing: nonEmpty$4(answer["missing"]) ? answer["missing"] : gapReason(claim),
			...nonEmpty$4(answer["get"]) ? { get: answer["get"] } : claim.get !== void 0 ? { get: claim.get } : {},
			looked_in: lookedIn
		}], materials)[0] ?? claim;
	});
}
function fillView(fill, round, materialInput) {
	return {
		schema: "bungo-fill-checked/v1",
		round,
		material: materialInput,
		gaps: fill.gaps,
		note: "An agent fetched passages from the original sources for the gaps of this round's brief. The host found every passage listed here in the copy of the source the agent saved; it did not open the sources itself. A gap marked unfilled is still a gap: nothing was fetched for it, and the reason is given."
	};
}
// src/core/terms.ts
const TERM_CATEGORIES = [
	{
		id: "structure",
		zh: "結構與節奏",
		en: "structure and pacing",
		picture: false
	},
	{
		id: "rhetoric",
		zh: "修辭手法",
		en: "rhetorical figures",
		picture: false
	},
	{
		id: "stance",
		zh: "視角與距離",
		en: "point of view and distance",
		picture: false
	},
	{
		id: "text-on-image",
		zh: "文字上的畫面感",
		en: "text on the image",
		picture: true
	},
	{
		id: "visual",
		zh: "畫面美學",
		en: "visual aesthetics",
		picture: true
	}
];
const TERM_BANK = [
	{
		id: "structure/suspense",
		category: "structure",
		zh: "懸念",
		en: "suspense",
		meaning: "先不給答案，讓讀者想知道後來怎樣而看下去。",
		meaning_en: "Hold back the outcome so the reader stays to find out.",
		hints: [
			"想要吸引人",
			"不要一次講完",
			"讓人想看下去"
		]
	},
	{
		id: "structure/contrast",
		category: "structure",
		zh: "反差",
		en: "contrast",
		meaning: "把兩個很不一樣的事實或語氣放在一起，讓兩邊都更鮮明。",
		meaning_en: "Set two unlike facts or tones side by side so each gets sharper.",
		hints: [
			"要有衝擊",
			"前後差很多比較會看",
			"要有落差感"
		]
	},
	{
		id: "structure/leaving-unsaid",
		category: "structure",
		zh: "留白",
		en: "leaving things unsaid",
		meaning: "刻意不說滿，留一拍或一句讓讀者自己補上。",
		meaning_en: "Leave a beat or a line unsaid so the reader fills it in.",
		hints: [
			"不要寫太滿",
			"讓人自己想",
			"點到為止"
		]
	},
	{
		id: "structure/foreshadowing",
		category: "structure",
		zh: "伏筆",
		en: "foreshadowing",
		meaning: "前面先放一個細節，後面再讓它有回報。",
		meaning_en: "Plant a detail early that pays off later.",
		hints: [
			"前面要埋一下",
			"後面才知道為什麼",
			"看到最後會懂"
		]
	},
	{
		id: "structure/callback",
		category: "structure",
		zh: "呼應",
		en: "callback",
		meaning: "把前面出現過的一句話或畫面在後面帶回來，變了樣或被完成。",
		meaning_en: "Bring an earlier line or image back later, changed or fulfilled.",
		hints: [
			"前面有講後面要再接到",
			"頭尾要接起來",
			"收得漂亮"
		]
	},
	{
		id: "structure/climax",
		category: "structure",
		zh: "層遞",
		en: "climax",
		meaning: "一層一層往上推到一個高點，而不是每一點都一樣重。",
		meaning_en: "Build in steps toward one peak instead of giving every point the same weight.",
		hints: [
			"愈來愈強",
			"最後再給重的",
			"要有堆疊"
		]
	},
	{
		id: "structure/pacing",
		category: "structure",
		zh: "節奏",
		en: "pacing",
		meaning: "哪裡放慢停留、哪裡加快帶過的速度安排。",
		meaning_en: "Where the piece slows down to linger and where it moves fast.",
		hints: [
			"太拖",
			"要有節奏感",
			"一下子就講完了"
		]
	},
	{
		id: "rhetoric/metaphor",
		category: "rhetoric",
		zh: "比喻",
		en: "figurative comparison",
		meaning: "用讀者已經有感覺的東西，去說明一個新的東西；明喻、隱喻、借喻都算。",
		meaning_en: "Explain a new thing as something the reader already knows the feel of; simile and metaphor both count.",
		hints: [
			"講人話",
			"用生活的東西比喻",
			"好懂一點"
		]
	},
	{
		id: "rhetoric/synesthesia",
		category: "rhetoric",
		zh: "通感",
		en: "synesthesia",
		meaning: "用一種感官的字去寫另一種感官，例如用溫度寫聲音。",
		meaning_en: "Describe one sense in the words of another, like a sound told as a temperature.",
		hints: [
			"讓人有感覺",
			"文字要有畫面",
			"要有溫度"
		]
	},
	{
		id: "rhetoric/parallelism",
		category: "rhetoric",
		zh: "排比",
		en: "parallelism",
		meaning: "三句以上同樣句型接連出現，累積出氣勢。",
		meaning_en: "Three or more clauses of the same shape in a row, building momentum.",
		hints: [
			"要有氣勢",
			"一句一句推上去",
			"好記一點"
		]
	},
	{
		id: "rhetoric/hypophora",
		category: "rhetoric",
		zh: "提問",
		en: "hypophora",
		meaning: "先自己提一個問題再回答，打開一個讀者想補上的缺口。",
		meaning_en: "Ask a question and answer it yourself, opening a gap the reader wants closed.",
		hints: [
			"先問一個問題抓住人",
			"開頭要勾人",
			"讓人想知道答案"
		]
	},
	{
		id: "rhetoric/irony",
		category: "rhetoric",
		zh: "反諷",
		en: "irony",
		meaning: "字面說一件事，真正的意思在它和事實之間的落差。",
		meaning_en: "The line says one thing and means the gap between that and what is true.",
		hints: [
			"用反的講",
			"酸一點",
			"不要正經八百"
		]
	},
	{
		id: "rhetoric/hyperbole",
		category: "rhetoric",
		zh: "誇飾",
		en: "hyperbole",
		meaning: "刻意說得比實際大，讓感受一眼就清楚。",
		meaning_en: "Overstate on purpose so the feeling is plain at once.",
		hints: [
			"要誇張一點",
			"更有張力",
			"太平淡了"
		]
	},
	{
		id: "stance/narrative-distance",
		category: "stance",
		zh: "敘事距離",
		en: "narrative distance",
		meaning: "敘述的聲音離當下那一刻有多近：在現場，還是從外面總結。",
		meaning_en: "How close the voice stands to the moment: inside the scene or summing up from outside.",
		hints: [
			"近一點看",
			"不要遠遠在講",
			"太像旁觀者"
		]
	},
	{
		id: "stance/scene",
		category: "stance",
		zh: "場景",
		en: "scene",
		meaning: "寫出一個正在發生的時刻，而不是把事情概述一遍。",
		meaning_en: "Show one moment as it happens instead of summarising what happened.",
		hints: [
			"像看到當下",
			"不要流水帳",
			"要有畫面"
		]
	},
	{
		id: "stance/limited-point-of-view",
		category: "stance",
		zh: "限知視角",
		en: "limited point of view",
		meaning: "只寫某一個人當下能知道、能看到的事。",
		meaning_en: "Tell only what one person could know or see at the time.",
		hints: [
			"用當事人的眼睛",
			"不要全知",
			"代入感"
		]
	},
	{
		id: "stance/second-person",
		category: "stance",
		zh: "第二人稱",
		en: "second person",
		meaning: "直接用「你」對讀者說話，把讀者放進情境裡。",
		meaning_en: "Address the reader as “you” and put them in the situation.",
		hints: [
			"要跟讀者講話",
			"拉近一點",
			"像在對我說"
		]
	},
	{
		id: "stance/free-indirect-discourse",
		category: "stance",
		zh: "自由間接引語",
		en: "free indirect discourse",
		meaning: "敘述不加引號地滑進人物自己的想法和口吻。",
		meaning_en: "The narration slips into a character's own thoughts and voice without quotation marks.",
		hints: [
			"像他自己在想",
			"有內心戲",
			"不要那麼客觀"
		]
	},
	{
		id: "stance/tone",
		category: "stance",
		zh: "語氣",
		en: "tone",
		meaning: "說話的人對題材和讀者的態度：認真、調侃、溫柔或冷靜。",
		meaning_en: "The attitude the voice takes to the subject and the reader: earnest, wry, warm, cool.",
		hints: [
			"口氣不對",
			"太硬",
			"要親切一點"
		]
	},
	{
		id: "text-on-image/typographic-hierarchy",
		category: "text-on-image",
		zh: "文字層級",
		en: "typographic hierarchy",
		meaning: "用字的大小和粗細，讓眼睛先讀主標再讀副標。",
		meaning_en: "Size and weight of the type decide that the title is read before the subtitle.",
		hints: [
			"主標題要跳出來",
			"分不出主次",
			"字都一樣大"
		]
	},
	{
		id: "text-on-image/line-breaks",
		category: "text-on-image",
		zh: "斷行",
		en: "line breaks",
		meaning: "一行字在哪裡換到下一行；斷點決定讀的人在哪裡停頓、哪幾個字落在行尾。",
		meaning_en: "Where a title or a line of text is broken; the break sets where the reader pauses and which words end a line.",
		hints: [
			"斷行要好念",
			"斷得很怪",
			"一行不要塞兩件事"
		]
	},
	{
		id: "text-on-image/white-space",
		category: "text-on-image",
		zh: "版面留白",
		en: "white space",
		meaning: "封面或標題區不塞滿字，讓那一行有呼吸的空間。",
		meaning_en: "Keep the cover or title block from filling up with text so the line can breathe.",
		hints: [
			"封面字不要太多",
			"不要擠",
			"太滿了"
		]
	},
	{
		id: "text-on-image/reading-path",
		category: "text-on-image",
		zh: "視覺動線",
		en: "reading path",
		meaning: "眼睛在封面上一行一行走過去的順序。",
		meaning_en: "The order in which the eye is meant to walk the lines on a cover.",
		hints: [
			"先看到哪一句要清楚",
			"眼睛不知道看哪",
			"很亂"
		]
	},
	{
		id: "text-on-image/tracking-and-leading",
		category: "text-on-image",
		zh: "字距與行距",
		en: "tracking and leading",
		meaning: "字與字、行與行之間的距離，決定文字看起來擠還是鬆。",
		meaning_en: "The space between letters and between lines, which makes text look cramped or loose.",
		hints: [
			"看起來很擠",
			"太鬆散",
			"字黏在一起"
		]
	},
	{
		id: "visual/color-tone",
		category: "visual",
		zh: "色調",
		en: "color tone",
		meaning: "整體顏色給人的感覺：偏暖或偏冷、濃或淡。",
		meaning_en: "The overall feel of the colors: warm or cool, rich or washed out.",
		hints: [
			"感覺很溫暖",
			"偏冷一點",
			"有電影感"
		]
	},
	{
		id: "visual/saturation",
		category: "visual",
		zh: "飽和度",
		en: "saturation",
		meaning: "顏色有多鮮豔，從純色到接近灰。",
		meaning_en: "How vivid the colors are, from pure color to nearly grey.",
		hints: [
			"太鮮豔",
			"灰灰的",
			"顏色很吵"
		]
	},
	{
		id: "visual/color-contrast",
		category: "visual",
		zh: "色彩對比",
		en: "color contrast",
		meaning: "用對立的顏色搭配，讓某個東西跳出來。",
		meaning_en: "Pair colors that pull against each other so one thing stands out.",
		hints: [
			"要跳出來",
			"對比要強",
			"糊成一片"
		]
	},
	{
		id: "visual/composition",
		category: "visual",
		zh: "構圖",
		en: "composition",
		meaning: "東西在畫面裡放在哪裡，以及眼睛怎麼被帶著看過去。",
		meaning_en: "Where things sit in the frame and how the eye is led across them.",
		hints: [
			"看起來不平衡",
			"很擠",
			"重點不明顯"
		]
	},
	{
		id: "visual/focal-point",
		category: "visual",
		zh: "視覺焦點",
		en: "focal point",
		meaning: "畫面上眼睛第一個落下的地方。",
		meaning_en: "The place in the frame where the eye lands first.",
		hints: [
			"主體要突出",
			"不知道要看哪裡",
			"重點被吃掉了"
		]
	},
	{
		id: "visual/depth-of-field",
		category: "visual",
		zh: "景深",
		en: "depth of field",
		meaning: "畫面裡多少是清楚的、多少是模糊的，告訴眼睛該看哪裡。",
		meaning_en: "How much of the frame is sharp and how much soft, telling the eye where to look.",
		hints: [
			"背景糊一點",
			"主體要清楚",
			"太平了"
		]
	},
	{
		id: "visual/lighting",
		category: "visual",
		zh: "光影",
		en: "light and shadow",
		meaning: "光從哪裡來、多硬、明暗對比多強，造出氣氛和立體感。",
		meaning_en: "Where the light comes from, how hard it is and how strong the contrast, which make mood and volume.",
		hints: [
			"要有氛圍",
			"更戲劇化",
			"太平光"
		]
	},
	{
		id: "visual/negative-space",
		category: "visual",
		zh: "負空間",
		en: "negative space",
		meaning: "主體周圍的空白，用來襯出主體。",
		meaning_en: "The empty area around the subject that frames it.",
		hints: [
			"要透氣",
			"不要塞滿",
			"太擁擠"
		]
	},
	{
		id: "visual/visual-hierarchy",
		category: "visual",
		zh: "視覺層次",
		en: "visual hierarchy",
		meaning: "靠大小、輕重、明暗安排，什麼先看、什麼後看。",
		meaning_en: "What is seen first, second and third, by size, weight and contrast.",
		hints: [
			"資訊太平",
			"分不出主次",
			"沒有層次"
		]
	},
	{
		id: "visual/texture",
		category: "visual",
		zh: "質感",
		en: "texture",
		meaning: "表面給人的材質感：顆粒、紙、玻璃、筆觸。",
		meaning_en: "The feel of a surface: grain, paper, glass, brushwork.",
		hints: [
			"看起來很廉價",
			"要有手作感",
			"太塑膠"
		]
	},
	{
		id: "visual/motion",
		category: "visual",
		zh: "動態",
		en: "motion",
		meaning: "畫面裡東西怎麼動：速度、緩急、方向、誰先動。",
		meaning_en: "How things move on screen: speed, easing, direction, what moves first.",
		hints: [
			"要有節奏感",
			"卡卡的",
			"很順"
		]
	},
	{
		id: "visual/film-language",
		category: "visual",
		zh: "鏡頭語言",
		en: "shot language",
		meaning: "用景別和角度說話：遠景、特寫、仰角、過肩。",
		meaning_en: "What shot size and angle say: wide, close-up, low angle, over the shoulder.",
		hints: [
			"要有臨場感",
			"像在旁邊看",
			"太死板"
		]
	},
	{
		id: "visual/editing-rhythm",
		category: "visual",
		zh: "剪輯節奏",
		en: "editing rhythm",
		meaning: "鏡頭的長短和順序，以及剪點落在拍子或台詞的哪裡。",
		meaning_en: "The length and order of the cuts, and where they land on the beat or the line.",
		hints: [
			"太拖",
			"要俐落",
			"剪得很碎"
		]
	}
];
function termCategory(id) {
	return TERM_CATEGORIES.find((c) => c.id === id);
}
function bankTerm(id) {
	return TERM_BANK.find((t) => t.id === id);
}
/** How a term is shown and named: the Traditional Chinese term first, the English name in parentheses. */
function termText(term) {
	return `${term.zh} (${term.en})`;
}
// src/core/reframe.ts
/**
* Reframe: naming a vague feeling in the words of a field.
*
* A person often says how a piece should feel in plain, open words ("I want
* it to grab people", "warmer"). A reframer, in its own run, may propose two
* to four named terms from literary craft, rhetoric or visual design that say
* what those words could mean, each tied to the exact span of the person's
* words it names, with a plain meaning in their language. Or it says there is
* nothing to reframe, and why. The person keeps, rewords or drops each term;
* nothing is kept by default. What they confirm is filed next to their words,
* which are never rewritten, and later write and review steps are given each
* confirmed term with its span (docs/design/bungo-design.md D-27).
*
* The host checks what it can check: that every span is in the person's
* words, that a bank term is named exactly as the bank names it, that a term
* outside the bank is flagged `new`, that the count is two to four and that
* nothing repeats. Whether the words are vague, and which term fits, is the
* reframer's judgement and the person's call. A reframe never sets a goal's
* effects and never picks a technique.
*/
/** What a reframe reads: a reaction to a round, the goal, or a direction note attached as material. */
const REFRAME_FROM = [
	"feel",
	"goal",
	"direction"
];
function isReframeFrom(value) {
	return REFRAME_FROM.includes(value);
}
/** One key per record that words are read from: a later reframe of the same words replaces an earlier one. */
function sourceKey(source) {
	switch (source.kind) {
		case "feel": return `feel:${source.reaction}`;
		case "goal": return `goal:${source.goal}`;
		case "direction": return `direction:${source.material}`;
	}
}
/**
* The digest of the words a reframe read, as the host records it next to the
* terms: the reaction's words, the goal's answers as one object, or the
* direction file's own sha256 as the story lists it.
*/
function wordsSha256(source, parts) {
	if (source.kind === "direction") return source.sha256;
	if (source.kind === "feel") return sha256(parts[0]?.text ?? "");
	return digestJson(Object.fromEntries(parts.map((p) => [p.part, p.text])));
}
/** Where a quote is in the words: the first part that holds it, as `findSpan` finds it. */
function findInParts(parts, quote) {
	for (const part of parts) {
		const span = findSpan(part.text, quote);
		if (span) return {
			part: part.part,
			...span
		};
	}
	return null;
}
/** Why there is nothing to reframe. The reframer says which. */
const NOTHING_REASONS = [
	"already_specific",
	"names_a_term",
	"no_evaluative_span"
];
const NOTHING_TEXT = {
	already_specific: "the words already say concretely what they want",
	names_a_term: "the words already name a technique or a term",
	no_evaluative_span: "no part of the words says how the piece should feel or read"
};
/** How many terms a proposal holds when it proposes any. */
const REFRAME_TERMS = {
	min: 2,
	max: 4
};
const REFRAME_SHAPE = "{\"reframe\":\"terms\",\"terms\":[{\"origin\":\"bank\",\"bank_id\":\"<the id of a term in the bank>\",\"term_zh\":\"<the bank's Traditional Chinese term, exactly>\",\"term_en\":\"<the bank's English term, exactly>\",\"quote\":\"<the exact span of the person's words it names, copied character for character>\",\"meaning\":\"<one plain line: what it would mean here, in the person's language>\",\"sign\":\"<only when the span could be another of your terms: what tells this one apart>\"},{\"origin\":\"new\",\"category\":\"<a category id>\",\"term_zh\":\"<the term in Traditional Chinese>\",\"term_en\":\"<the English name the field uses>\",\"quote\":\"<the exact span>\",\"meaning\":\"<one plain line>\"}]}  or, when there is nothing to reframe: {\"reframe\":\"none\",\"reason\":\"already_specific|names_a_term|no_evaluative_span\",\"note\":\"<one short line>\"}";
function isRecord$3(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function nonEmpty$3(value) {
	return typeof value === "string" && value.trim() !== "";
}
const HAN = /\p{Script=Han}/u;
const LATIN = /[A-Za-z]/;
/** The bank terms that share a name with this one, in either language. */
function bankNamed(zh, en) {
	const z = tight(zh);
	const e = tight(en).toLowerCase();
	return TERM_BANK.filter((t) => tight(t.zh) === z || tight(t.en).toLowerCase() === e);
}
/**
* A proposal counts only when every term holds: a span the host finds in the
* person's words; a bank term named exactly as the bank names it; a term
* outside the bank flagged `new`, in a known category, and not a bank term
* under another flag; two to four terms, none twice. Or it says there is
* nothing to reframe, with one of the reasons, and proposes nothing.
*/
function validateReframeProposal(raw, expected) {
	if (!isRecord$3(raw)) return ["reframe.json is not a JSON object"];
	const problems = [];
	problems.push(...schemaProblems(raw, "bungo-reframe/v1"));
	const kind = raw["reframe"];
	if (kind === "none") {
		if (!NOTHING_REASONS.includes(raw["reason"])) problems.push(`reason must be one of ${NOTHING_REASONS.join(", ")} when reframe is "none"`);
		const note = raw["note"];
		if (note !== void 0 && typeof note !== "string") problems.push("note must be text");
		else if (typeof note === "string" && note.length > 400) problems.push(tooLong("note", note.length, 400));
		const terms = raw["terms"];
		if (terms !== void 0 && !(Array.isArray(terms) && terms.length === 0)) problems.push("reframe is \"none\": leave terms out, or give an empty list");
		return problems;
	}
	if (kind !== "terms") return [...problems, "reframe must be \"terms\" or \"none\""];
	if (raw["reason"] !== void 0) problems.push("reason belongs to reframe \"none\"; leave it out when you propose terms");
	const terms = raw["terms"];
	if (!Array.isArray(terms)) return [...problems, "terms must be a list"];
	if (terms.length < REFRAME_TERMS.min || terms.length > REFRAME_TERMS.max) problems.push(`terms holds ${terms.length}; propose ${REFRAME_TERMS.min} to ${REFRAME_TERMS.max}, or say "none" with a reason`);
	const names = /* @__PURE__ */ new Set();
	for (const [i, term] of terms.entries()) {
		const at = `terms[${i}]`;
		if (!isRecord$3(term)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		const zh = term["term_zh"];
		const en = term["term_en"];
		if (!nonEmpty$3(zh)) problems.push(`${at} needs term_zh: the term in Traditional Chinese`);
		else if (zh.length > 40) problems.push(tooLong(`${at}.term_zh`, zh.length, 40));
		else if (!HAN.test(zh)) problems.push(`${at}.term_zh must be the term in Traditional Chinese`);
		if (!nonEmpty$3(en)) problems.push(`${at} needs term_en: the English name the field uses`);
		else if (en.length > 40) problems.push(tooLong(`${at}.term_en`, en.length, 40));
		else if (!LATIN.test(en)) problems.push(`${at}.term_en must be the English name of the term`);
		const origin = term["origin"];
		if (origin === "bank") {
			const id = term["bank_id"];
			const known = typeof id === "string" ? bankTerm(id) : void 0;
			if (!known) problems.push(`${at}.bank_id "${String(id)}" is not a term of the bank; a term outside the bank is origin "new"`);
			else {
				if (zh !== known.zh || en !== known.en) problems.push(`${at} names bank term "${known.id}" as "${String(zh)} (${String(en)})"; the bank names it "${termText(known)}": copy both names exactly`);
				if (term["category"] !== void 0 && term["category"] !== known.category) problems.push(`${at}.category: bank term "${known.id}" is in "${known.category}"`);
			}
		} else if (origin === "new") {
			if (term["bank_id"] !== void 0) problems.push(`${at} is origin "new" and has a bank_id; a bank term is origin "bank"`);
			const category = term["category"];
			if (typeof category !== "string" || !termCategory(category)) problems.push(`${at}.category must be one of ${TERM_CATEGORIES.map((c) => c.id).join(", ")}`);
			if (nonEmpty$3(zh) && nonEmpty$3(en)) {
				const same = bankNamed(zh, en);
				if (same.length > 0) problems.push(`${at} is origin "new" but the bank has ${same.map((t) => `"${termText(t)}" (${t.id})`).join(", ")}: name a bank term as origin "bank" with its id`);
			}
		} else problems.push(`${at}.origin must be "bank" or "new"`);
		const quote = term["quote"];
		if (!nonEmpty$3(quote)) problems.push(`${at} needs quote: the span of the person's words it names`);
		else if (findInParts(expected.parts, quote) === null) problems.push(`${at}.quote is not in the person's words, character for character`);
		const meaning = term["meaning"];
		if (!nonEmpty$3(meaning)) problems.push(`${at} needs meaning: one plain line`);
		else if (meaning.length > 200) problems.push(tooLong(`${at}.meaning`, meaning.length, 200));
		const sign = term["sign"];
		if (sign !== void 0 && typeof sign !== "string") problems.push(`${at}.sign must be text`);
		else if (typeof sign === "string" && sign.length > 200) problems.push(tooLong(`${at}.sign`, sign.length, 200));
		for (const name of [
			zh,
			en,
			origin === "bank" ? term["bank_id"] : void 0
		]) {
			if (!nonEmpty$3(name)) continue;
			const key = tight(name).toLowerCase();
			if (names.has(key)) problems.push(`${at} repeats "${name}", which an earlier term names`);
			names.add(key);
		}
	}
	return problems;
}
/** What a validated proposal says. Each quote is taken again from the person's own words. */
function proposalOf(raw, parts) {
	const doc = raw;
	if (doc["reframe"] === "none") return {
		kind: "none",
		reason: doc["reason"],
		note: typeof doc["note"] === "string" ? doc["note"].trim() : ""
	};
	const terms = [];
	for (const item of doc["terms"]) {
		const span = findInParts(parts, item["quote"]);
		if (!span) continue;
		const text = parts.find((p) => p.part === span.part)?.text ?? "";
		const bank = item["origin"] === "bank" ? bankTerm(item["bank_id"]) : void 0;
		const sign = typeof item["sign"] === "string" ? item["sign"].trim() : "";
		terms.push({
			id: `t${terms.length + 1}`,
			term_zh: item["term_zh"].trim(),
			term_en: item["term_en"].replace(/\s+/g, " ").trim(),
			category: bank ? bank.category : item["category"],
			meaning: item["meaning"].trim(),
			quote: text.slice(span.start, span.end),
			span,
			origin: bank ? "bank" : "new",
			...bank ? { bank_id: bank.id } : {},
			...sign !== "" ? { sign } : {}
		});
	}
	return {
		kind: "terms",
		terms
	};
}
/** The text a term is shown and named by: Traditional Chinese, then English in parentheses. */
function proposedText(term) {
	return termText({
		zh: term.term_zh,
		en: term.term_en
	});
}
/** The latest reframe of the same words a person confirmed, or null. */
function latestReframe(records, key) {
	let found = null;
	for (const record of records) if (record.type === "reframe" && fromPerson(record.source) && sourceKey(record.from) === key) found = record;
	return found;
}
/** Where a name stands in a text: every [start, end), Chinese as is, English as whole words in any case. */
function nameAt(text, name, latin) {
	const out = [];
	if (latin) {
		const words = name.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
		const pattern = new RegExp(`(?<![A-Za-z])${words.join("\\s+")}(?![A-Za-z])`, "gi");
		for (const m of text.matchAll(pattern)) out.push([m.index, m.index + m[0].length]);
		return out;
	}
	const flat = tight(name);
	if (flat === "") return out;
	for (let at = text.indexOf(flat); at !== -1; at = text.indexOf(flat, at + 1)) out.push([at, at + flat.length]);
	return out;
}
/**
* True when the person's words name the term: its Chinese, or its English as
* whole words in any case. Where a longer bank name holds it at the same
* place, that is the name they said: naming 版面留白 does not name 留白, and
* "color contrast" does not name "contrast".
*/
function wordsName(words, term) {
	const zhText = tight(words);
	const enText = words.normalize("NFC");
	const said = (text, name, latin, longer) => {
		const covers = longer.flatMap((other) => nameAt(text, other, latin));
		return nameAt(text, name, latin).some(([start, end]) => !covers.some(([s, e]) => s <= start && e >= end));
	};
	const longerZh = TERM_BANK.map((t) => tight(t.zh)).filter((zh) => zh !== tight(term.zh) && zh.includes(tight(term.zh)));
	const en = term.en.toLowerCase().replace(/\s+/g, " ").trim();
	const longerEn = TERM_BANK.map((t) => t.en.toLowerCase().replace(/\s+/g, " ").trim()).filter((other) => other !== en && new RegExp(`(^|[^a-z])${en.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z])`).test(other));
	return said(zhText, term.zh, false, longerZh) || said(enText, term.en, true, longerEn);
}
/**
* The reframes in force for a round: for each set of words, the latest
* record a person confirmed, while those words are still what the round is
* written from. A reaction's terms go with the round that answers it, as its
* feedback entries do; a goal's while it is the goal and its answers are the
* same; a direction file's while it is attached with the same digest.
*/
function reframesInForce(records, current) {
	const latest = /* @__PURE__ */ new Map();
	for (const record of records) if (record.type === "reframe" && fromPerson(record.source)) latest.set(sourceKey(record.from), record);
	return [...latest.values()].filter((record) => {
		const from = record.from;
		switch (from.kind) {
			case "feel": return current.reaction === from.reaction;
			case "goal": return current.goal?.id === from.goal && current.goal.sha256 === record.words_sha256;
			case "direction": return current.directions.some((d) => d.name === from.material && d.sha256 === from.sha256);
		}
	});
}
function reframeBrief(records) {
	const out = [];
	for (const record of records) for (const term of record.terms) out.push({
		id: `r${out.length + 1}`,
		term_zh: term.term_zh,
		term_en: term.term_en,
		category: term.category,
		picture: termCategory(term.category)?.picture === true,
		meaning: term.meaning,
		quote: term.quote,
		from: record.from.kind,
		origin: term.origin,
		...term.bank_id !== void 0 ? { bank_id: term.bank_id } : {},
		record: record.id,
		term: term.id
	});
	return out;
}
const REFRAME_ANSWERS = [
	"answered",
	"partly",
	"not"
];
const REVIEW_REFRAME_SHAPE = "\"reframe\":[{\"term\":\"<term id>\",\"variants\":[{\"id\":\"<variant id>\",\"answered\":\"answered|partly|not\",\"note\":\"<short: how this variant uses the term as its meaning allows, where it overdoes it, or what is missing>\"}]}]";
/**
* The part of a draft review about the confirmed terms: for every term and
* every variant, `answered`, `partly` or `not`, with a short note. Notes, not
* a gate: nothing is passed or failed.
*/
function validateReviewReframe(raw, expected) {
	if (expected.terms.length === 0) return [];
	const problems = [];
	const items = raw["reframe"];
	if (!Array.isArray(items)) return ["reframe must be a list: one item per term the person confirmed"];
	for (const term of expected.terms) {
		const said = items.filter((item) => isRecord$3(item) && item["term"] === term.id);
		if (said.length === 0) {
			problems.push(`reframe says nothing about term "${term.id}" (${proposedText(term)})`);
			continue;
		}
		if (said.length > 1) problems.push(`reframe speaks to term "${term.id}" more than once`);
		const per = Array.isArray(said[0]["variants"]) ? said[0]["variants"] : [];
		for (const id of expected.variantIds) {
			const at = `reframe on term "${term.id}", variant "${id}"`;
			const hits = per.filter((v) => isRecord$3(v) && v["id"] === id);
			const hit = hits[0];
			if (!isRecord$3(hit)) {
				problems.push(`${at}: missing`);
				continue;
			}
			if (hits.length > 1) problems.push(`${at}: given more than once`);
			if (!REFRAME_ANSWERS.includes(hit["answered"])) problems.push(`${at}: answered must be one of ${REFRAME_ANSWERS.join(", ")}`);
			if (!nonEmpty$3(hit["note"])) problems.push(`${at}: needs a short note`);
			else if (hit["note"].length > 400) problems.push(tooLong(`${at}: the note`, hit["note"].length, 400));
		}
		for (const v of per) if (isRecord$3(v) && !expected.variantIds.includes(String(v["id"]))) problems.push(`reframe on term "${term.id}" names "${String(v["id"])}", which is not one of the variants`);
	}
	for (const item of items) if (isRecord$3(item) && !expected.terms.some((t) => t.id === item["term"])) problems.push(`reframe on "${String(item["term"])}", which is not a term the person confirmed`);
	return problems;
}
function reviewReframeOf(raw) {
	return (isRecord$3(raw) && Array.isArray(raw["reframe"]) ? raw["reframe"] : []).filter(isRecord$3).map((item) => ({
		term: String(item["term"]),
		variants: (Array.isArray(item["variants"]) ? item["variants"] : []).filter(isRecord$3).map((v) => ({
			id: String(v["id"]),
			answered: v["answered"],
			note: String(v["note"])
		}))
	}));
}
// src/core/draft.ts
/**
* The draft loop: one command writes a round of variants, one independent
* review pass gives short notes, and the person answers with how it reads.
*
*   draft   a brief is made first (who reads the piece, and what the material
*           explains or only names); with the `fill` module on, an agent
*           fetches the original sources for what is only named and the
*           material check is made again; a writer writes two or three
*           variants in one packet; a reviewer, in its own run, reads them
*           and returns notes and a few directions
*   feel    the person says how it reads, in their own words, and may pick a
*           direction; the next round is written from that
*   accept  the person accepts a variant; nothing is final before that
*
* The review is not a gate in front of the person: they always see the
* drafts. What stays fixed is that every draft is reviewed by someone who did
* not write it, and that only a person's acceptance makes a draft final.
*
* Optional modules add steps around the writer. They are off unless the
* project's rules layers switch them on.
*/
const DRAFT_STEP_IDS = [
	"brief",
	"fill",
	"recheck",
	"research",
	"outline",
	"write",
	"fact-check",
	"review",
	"rewrite",
	"align"
];
/** How many variants a writer hands in for one round. */
const VARIANTS = {
	min: 2,
	max: 3
};
/** How many directions a reviewer offers for the next round. */
const DIRECTIONS = {
	min: 3,
	max: 4
};
const DRAFT_REVIEW_SHAPE = "{\"principles\":{\"fit\":\"yes|partly|no\",\"notes\":\"<short: are the principles the right ones for this genre, and well combined here>\"},\"goal\":{\"fit\":\"yes|partly|no\",\"notes\":\"<short: is the content right for the goal>\"},\"variants\":[{\"id\":\"<variant id>\",\"notes\":\"<short: how this one reads>\"}],\"directions\":[{\"id\":\"d1\",\"label\":\"<a few words>\",\"change\":\"<what a rewrite in this direction would change in these drafts, and how it would read>\"}]}";
/** The same shape with one note per bar, for a project that has a scoring standard. */
const DRAFT_REVIEW_SHAPE_WITH_BARS = `${DRAFT_REVIEW_SHAPE.slice(0, -1)},"bars":[{"bar":"<bar id>","notes":"<short: how the drafts stand against this bar>"}]}`;
/**
* The shape a reviewer is shown for this round: the notes every review has,
* what each paragraph gives the reader, one note per bar when the project has
* a standard, and, from the second round on, what it says about each entry of
* the person's feedback.
*/
function draftReviewShape(has) {
	const parts = [(has.bars ? DRAFT_REVIEW_SHAPE_WITH_BARS : DRAFT_REVIEW_SHAPE).slice(0, -1)];
	if (has.reader === true) parts.push(REVIEW_READER_SHAPE);
	if (has.baseDraft === true) parts.push(REVIEW_BASE_DRAFT_SHAPE);
	if (has.feedback.length > 0) parts.push(REVIEW_FEEDBACK_SHAPE);
	if (anchoredEntries(has.feedback).length > 0) parts.push(REVIEW_RHETORIC_SHAPE);
	if ((has.reframe ?? []).length > 0) parts.push(REVIEW_REFRAME_SHAPE);
	return `${parts.join(",")}}`;
}
/**
* What a reviewer says, per variant, about how it treated the base draft,
* when the round has one (D-24).
*/
const REVIEW_BASE_DRAFT_SHAPE = "\"base_draft\":[{\"variant\":\"<variant id>\",\"notes\":\"<short: passages of the base draft this variant dropped or rewrote without listing them, listed changes that nothing the person said or the goal asked for, or that it kept what was not asked to change>\"}]";
/** How a variant changed a passage of the base draft. */
const BASE_CHANGES = ["removed", "rewritten"];
/**
* The writer's output shape when the round has a base draft: each variant
* also lists what it removed or substantially rewrote of it, and why.
*/
const WRITE_SHAPE_WITH_BASE = "{\"variants\":[{\"id\":\"v1\",\"approach\":\"<one line: what this variant tries, in terms of the goal>\",\"text\":\"<the complete copy>\",\"changes_from_base\":[{\"passage\":\"<a passage of the base draft, copied exactly as it is written there>\",\"change\":\"removed|rewritten\",\"why\":\"<what in the goal, in what the person said, in the direction or in a gap of the brief asks for this change>\"}]},{\"id\":\"v2\",\"approach\":\"...\",\"text\":\"...\",\"changes_from_base\":[]}],\"open_questions\":[\"<writing questions you could not settle>\"]}";
const DRAFT_STEPS = [
	{
		id: "brief",
		module: null,
		stage: "copy",
		role: "reviewer",
		kind: "review",
		task: "Before anything is written, read the goal and the attached material the way the piece's reader will meet it, and hand in two things. Write no copy. (1) A reader card: who reads this piece, what they already know, and what they should walk away with, as concrete takeaways. Start from what the person said in the goal. Add from the material only what the goal leaves open, and say in `basis`, in two or three short sentences, which part is the person's and which is yours. (2) A material check: every fact, stance, claim or term about the subject that the copy is likely to state, and whose it is in the material. The goal is not one of them. The goal says what the piece should do for its reader (what they understand, feel or remember); it goes into the reader card and is never a claim, never needs a source and is never a gap. Do not list the goal, a restatement of it or an inference from it, and never put the goal in `who`. For each, find the passage of the material that says concretely how it works or gives an example, and quote it exactly; when the material only names it, mark it a gap, say what is missing and what someone would have to go and get. Do not fill a gap yourself and do not look anything up: a gap is shown to the person as a gap, and fetching a source is another step's work. Apply the principle skills below for what a reader card holds and for when something counts as explained. Keep it short: the person reads it before the drafts.",
		required: [BRIEF_FILE],
		optional: ["notes.md"],
		shape: BRIEF_SHAPE,
		network: false
	},
	{
		id: "fill",
		module: "fill",
		stage: "copy",
		role: "researcher",
		kind: "content",
		task: "The brief of this round found things the material names and does not explain. Go to the original sources and fetch what explains them. Write no copy. For each gap below: find the original source (the page, the thread, the talk, the episode itself, not a summary of it), save the text of the source as you retrieved it, and record the passages that say concretely how the thing works or give the example: the exact words, the address of the source, where in the source they are, and the day you fetched it. Never invent, complete, translate or tidy a passage, and take nothing from memory: a quote is what the source says, in the source's language. A gap you cannot fill comes back as unfilled with the reason. That is a result, not a failure: an honest unfilled is worth more than a passage nobody can find.",
		required: [FILL_FILE],
		optional: ["notes.md", ...snapshotNames()],
		shape: FILL_SHAPE,
		network: true
	},
	{
		id: "recheck",
		module: "fill",
		stage: "copy",
		role: "reviewer",
		kind: "review",
		task: "An agent fetched passages from the original sources for gaps the brief of this round found. You did not fetch them. Write no copy. For each gap below, read what was fetched for it and say whether the material now explains it: when a passage says concretely how the thing works or gives the example, mark it explained and quote those words exactly, with the material input they are in; when the passages still only name it, it is still a gap: say what is still missing. Look nothing up yourself. Apply the principle skills below for when something counts as explained.",
		required: [RECHECK_FILE],
		optional: ["notes.md"],
		shape: RECHECK_SHAPE,
		network: false
	},
	{
		id: "research",
		module: "research",
		stage: "copy",
		role: "researcher",
		kind: "content",
		task: "Research what this piece needs before it is written: the claims, sources, examples and counter-evidence a writer can rely on for the topic and the goal. Read the attached material first and look up only what it does not hold. Say so plainly when there is no data.",
		required: ["research.json"],
		optional: ["notes.md"],
		shape: "{\"findings\":[{\"claim\":\"...\",\"sources\":[{\"ref\":\"<url, citation or material file>\",\"note\":\"...\"}]}],\"examples\":[{\"text\":\"...\",\"ref\":\"...\"}]}",
		network: true
	},
	{
		id: "outline",
		module: "outline",
		stage: "outline",
		role: "writer",
		kind: "content",
		task: "Write the angle and a descriptive outline for this piece, from the goal, the topic and the attached material. When the material already holds an outline, start from it: keep what serves the goal and say what you changed. Do not start again from nothing.",
		required: ["outline.json"],
		optional: ["notes.md"],
		shape: "{\"angle\":\"<the stance in one or two sentences>\",\"beats\":[{\"id\":\"b1\",\"says\":\"<what this part tells the audience>\"}],\"kept_from_material\":\"<what you kept from an attached outline, or null>\"}",
		network: false
	},
	{
		id: "write",
		module: null,
		stage: "copy",
		role: "writer",
		kind: "content",
		task: "Write the copy for this piece as two or three variants. The variants differ in approach, not in polish: each is a complete piece the person could accept as it is. Work from the goal, the topic and the attached material. When the material already holds a script or an outline, write from it instead of starting from nothing. Apply the principle skills below as they fit this genre, and say in one line per variant what it tries. Every piece is decided from the goal; there are no fixed copy or hook types. Do not ask the person how to write it.",
		required: ["variants.json"],
		optional: ["notes.md"],
		shape: "{\"variants\":[{\"id\":\"v1\",\"approach\":\"<one line: what this variant tries, in terms of the goal>\",\"text\":\"<the complete copy>\"},{\"id\":\"v2\",\"approach\":\"...\",\"text\":\"...\"}],\"open_questions\":[\"<writing questions you could not settle>\"]}",
		network: false
	},
	{
		id: "fact-check",
		module: "fact_check",
		stage: "script",
		role: "fact-checker",
		kind: "review",
		task: "Check every factual sentence of every variant against the attached material and the research. You run in your own context and you wrote none of it. For each claim say whether a source supports it and which one. Report; do not edit the variants.",
		required: ["fact-check.json"],
		optional: ["notes.md"],
		shape: `{"claims":[{"variant":"<variant id>","sentence":"<the sentence, as written>","status":"supported|unsupported|unclear","source":"<the material file or research ref that supports it, or null>","note":"..."}]}`,
		network: true
	},
	{
		id: "review",
		module: null,
		stage: "copy",
		role: "reviewer",
		kind: "review",
		task: "Read the variants as a reader who has not seen how they were written. You run in your own context and you are never their author. Judge three things only. (a) Principles: are the aesthetic principles the right ones for this genre, and are they combined well in these drafts? (b) Goal: is the content right for the goal the person set? (c) Reader: paragraph by paragraph, what does the reader on the reader card gain, and does the copy use a term, a name or a stance it never explains? Give short notes, not a verdict: the person reads the drafts either way and decides by how they read. Then offer three or four directions the next round could take. Each direction is about these drafts: say what would change and how it would read. No general advice and no fixed list. Do not edit the drafts.",
		required: ["review.json"],
		optional: ["notes.md"],
		shape: DRAFT_REVIEW_SHAPE,
		network: false
	}
];
function draftStep(id) {
	return DRAFT_STEPS.find((s) => s.id === id);
}
/** The steps of one round, in order, for the modules that are on. */
function draftPlan(modules) {
	return DRAFT_STEPS.filter((s) => s.module === null || modules[s.module]);
}
/**
* A draft round always has a writer and a reviewer that is not the writer,
* and a brief that is made before the writer starts and is not the writer's.
*/
function draftPlanProblems(plan) {
	const problems = [];
	const write = plan.find((s) => s.id === "write");
	const review = plan.find((s) => s.id === "review");
	const brief = plan.find((s) => s.id === "brief");
	if (!brief) problems.push("a round has no brief: no reader card and no check of the material");
	if (brief && write && brief.role === write.role) problems.push("the brief is made by the writer's role");
	if (brief && write && plan.indexOf(brief) > plan.indexOf(write)) problems.push("the brief comes after the draft");
	const fill = plan.find((s) => s.id === "fill");
	const recheck = plan.find((s) => s.id === "recheck");
	if (fill && !recheck) problems.push("what the fill step fetched is not checked again before the draft");
	if (recheck && !fill) problems.push("a re-check without a fill step has nothing to check");
	if (fill && recheck && fill.role === recheck.role) problems.push("the re-check is made by the role that fetched the passages");
	if (fill && write && fill.role === write.role) problems.push("the passages are fetched by the writer's role");
	if (fill && brief && plan.indexOf(fill) < plan.indexOf(brief)) problems.push("the fill step comes before the brief that finds the gaps");
	if (fill && recheck && plan.indexOf(recheck) < plan.indexOf(fill)) problems.push("the re-check comes before the fill step");
	if (recheck && write && plan.indexOf(recheck) > plan.indexOf(write)) problems.push("the re-check comes after the draft");
	if (!write) problems.push("a round has no writer");
	if (!review) problems.push("a round has no independent review");
	if (write && review && write.role === review.role) problems.push("the reviewer has the writer's role");
	if (write && review && plan.indexOf(review) < plan.indexOf(write)) problems.push("the review comes before the draft");
	return problems;
}
function isRecord$2(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function nonEmpty$2(value) {
	return typeof value === "string" && value.trim() !== "";
}
function squash(text) {
	return text.replace(/\s+/g, " ").trim();
}
const ABOLISHED = "fixed copy and hook types are abolished";
function validateVariants(raw, goalId, expected = {}) {
	if (!isRecord$2(raw)) return ["variants.json is not a JSON object"];
	const problems = [];
	problems.push(...schemaProblems(raw, "bungo-variants/v1"));
	problems.push(...goalRefProblems(raw, goalId));
	const variants = raw["variants"];
	if (!Array.isArray(variants) || variants.length < VARIANTS.min || variants.length > VARIANTS.max) problems.push(`variants must be a list of ${VARIANTS.min} to ${VARIANTS.max}${Array.isArray(variants) ? `; it holds ${variants.length}` : ""}`);
	const ids = /* @__PURE__ */ new Set();
	const texts = /* @__PURE__ */ new Set();
	for (const [i, variant] of (Array.isArray(variants) ? variants : []).entries()) {
		const at = `variants[${i}]`;
		if (!isRecord$2(variant)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		const id = variant["id"];
		if (typeof id !== "string" || !ITEM_ID.test(id)) problems.push(`${at} needs a short id of lowercase letters, digits and "-", at most 24 characters`);
		else if (ids.has(id)) problems.push(`${at}: id "${id}" is used twice`);
		else ids.add(id);
		if (!nonEmpty$2(variant["approach"])) problems.push(`${at} needs approach: one line on what it tries`);
		if (!nonEmpty$2(variant["text"])) problems.push(`${at} needs text`);
		else if (texts.has(squash(variant["text"]))) problems.push(`${at} has the same text as an earlier variant`);
		else texts.add(squash(variant["text"]));
		if (expected.baseDraft === true) problems.push(...baseChangeProblems(variant["changes_from_base"], at));
	}
	for (const where of abolishedKeys(raw)) problems.push(`${where}: ${ABOLISHED}`);
	return problems;
}
/**
* The list a variant gives of what it removed or rewrote of the base draft:
* its form only. Whether each passage is in the base draft is looked up
* apart (`checkBaseChanges`) and told to the reviewer, never a refusal: a
* retyped quote is not a reason to throw a round away. Whether the list is
* complete, and whether each reason holds, is the reviewer's to judge.
*/
function baseChangeProblems(raw, at) {
	if (!Array.isArray(raw)) return [`${at} needs changes_from_base: a list of the passages of the base draft it removed or substantially rewrote, each with why (an empty list when it kept them all)`];
	const problems = [];
	for (const [i, entry] of raw.entries()) {
		const where = `${at}.changes_from_base[${i}]`;
		if (!isRecord$2(entry)) {
			problems.push(`${where} is not an object`);
			continue;
		}
		if (!nonEmpty$2(entry["passage"])) problems.push(`${where} needs passage: the passage of the base draft, as written there`);
		if (!BASE_CHANGES.includes(entry["change"])) problems.push(`${where}.change must be one of ${BASE_CHANGES.join(", ")}`);
		if (!nonEmpty$2(entry["why"])) problems.push(`${where} needs why: what in the goal, the person's words, the direction or a gap of the brief asks for it`);
		else if (entry["why"].length > 900) problems.push(tooLong(`${where}.why`, entry["why"].length, 900, "keep it short"));
	}
	return problems;
}
/**
* Look every passage a variant says it removed or rewrote up in the host's
* own copy of the base draft. A passage that is not there is not refused: the
* reviewer is told, and judges what the variant did.
*/
function checkBaseChanges(variants, baseText) {
	return variants.flatMap((variant) => (variant.changes_from_base ?? []).map((change) => ({
		variant: variant.id,
		...change,
		found: quotedInMaterial(baseText, change.passage)
	})));
}
/** The variants of a validated doc. */
function variantsOf(raw) {
	return (isRecord$2(raw) && Array.isArray(raw["variants"]) ? raw["variants"] : []).filter(isRecord$2).map((v) => {
		const changes = Array.isArray(v["changes_from_base"]) ? v["changes_from_base"].filter(isRecord$2).map((c) => ({
			passage: String(c["passage"]),
			change: c["change"] === "removed" ? "removed" : "rewritten",
			why: String(c["why"])
		})) : void 0;
		return {
			id: String(v["id"]),
			approach: String(v["approach"]),
			text: String(v["text"]),
			...changes ? { changes_from_base: changes } : {}
		};
	});
}
const FITS = [
	"yes",
	"partly",
	"no"
];
function noteProblems(raw, at) {
	if (!nonEmpty$2(raw)) return [`${at} needs a short note`];
	return raw.length > 900 ? [tooLong(at, raw.length, 900, "notes are short")] : [];
}
/**
* A draft review counts only for the exact bytes it names. It carries notes
* on two questions and a few directions; it has no verdict to pass or fail.
*/
function validateDraftReview(raw, expected) {
	if (!isRecord$2(raw)) return ["review.json is not a JSON object"];
	const problems = [];
	problems.push(...schemaProblems(raw, "bungo-draft-review/v1"));
	problems.push(...reviewedProblems(raw["reviewed"], expected.targets));
	for (const key of ["principles", "goal"]) {
		const part = raw[key];
		if (!isRecord$2(part)) {
			problems.push(`${key} needs fit and notes`);
			continue;
		}
		if (!FITS.includes(part["fit"])) problems.push(`${key}.fit must be one of ${FITS.join(", ")}`);
		problems.push(...noteProblems(part["notes"], `${key}.notes`));
	}
	const variants = Array.isArray(raw["variants"]) ? raw["variants"] : [];
	if (!Array.isArray(raw["variants"])) problems.push("variants must be a list");
	for (const id of expected.variantIds) {
		const hit = variants.find((v) => isRecord$2(v) && v["id"] === id);
		if (!isRecord$2(hit)) problems.push(`no notes on variant "${id}"`);
		else problems.push(...noteProblems(hit["notes"], `the notes on variant "${id}"`));
	}
	for (const variant of variants) if (isRecord$2(variant) && !expected.variantIds.includes(String(variant["id"]))) problems.push(`notes on "${String(variant["id"])}", which is not one of the variants`);
	const directions = raw["directions"];
	if (!Array.isArray(directions) || directions.length < DIRECTIONS.min || directions.length > DIRECTIONS.max) problems.push(`directions must be a list of ${DIRECTIONS.min} to ${DIRECTIONS.max}${Array.isArray(directions) ? `; it holds ${directions.length}` : ""}`);
	const ids = /* @__PURE__ */ new Set();
	const labels = /* @__PURE__ */ new Set();
	for (const [i, direction] of (Array.isArray(directions) ? directions : []).entries()) {
		const at = `directions[${i}]`;
		if (!isRecord$2(direction)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		const id = direction["id"];
		if (typeof id !== "string" || !ITEM_ID.test(id)) problems.push(`${at} needs a short id of lowercase letters, digits and "-", at most 24 characters`);
		else if (ids.has(id)) problems.push(`${at}: id "${id}" is used twice`);
		else ids.add(id);
		const label = direction["label"];
		if (!nonEmpty$2(label)) problems.push(`${at} needs a label of a few words`);
		else if (label.length > 80) problems.push(tooLong(`${at}.label`, label.length, 80));
		else if (labels.has(squash(label).toLowerCase())) problems.push(`${at} repeats the label of an earlier direction`);
		else labels.add(squash(label).toLowerCase());
		problems.push(...noteProblems(direction["change"], `${at}.change`));
	}
	if (expected.barIds.length > 0) {
		const bars = Array.isArray(raw["bars"]) ? raw["bars"] : [];
		for (const id of expected.barIds) {
			const hit = bars.find((b) => isRecord$2(b) && b["bar"] === id);
			if (!isRecord$2(hit)) problems.push(`no note on bar "${id}" of the project's scoring standard`);
			else problems.push(...noteProblems(hit["notes"], `the note on bar "${id}"`));
		}
	}
	if (expected.reader) problems.push(...validateReaderValue(raw, expected.reader.variants));
	if (expected.baseDraft === true) {
		const notes = Array.isArray(raw["base_draft"]) ? raw["base_draft"] : [];
		if (!Array.isArray(raw["base_draft"])) problems.push("base_draft must be a list: one note per variant on how it treated the base draft");
		for (const id of expected.variantIds) {
			const hit = notes.find((n) => isRecord$2(n) && n["variant"] === id);
			if (!isRecord$2(hit)) problems.push(`no base_draft note on variant "${id}"`);
			else problems.push(...noteProblems(hit["notes"], `the base_draft note on variant "${id}"`));
		}
		for (const note of notes) if (isRecord$2(note) && !expected.variantIds.includes(String(note["variant"]))) problems.push(`a base_draft note on "${String(note["variant"])}", which is not one of the variants`);
	}
	if (expected.feedback) problems.push(...validateReviewFeedback(raw, expected.feedback));
	if (expected.reframe && expected.reframe.length > 0) problems.push(...validateReviewReframe(raw, {
		terms: expected.reframe,
		variantIds: expected.variantIds
	}));
	for (const where of abolishedKeys(raw)) problems.push(`${where}: ${ABOLISHED}`);
	return problems;
}
/**
* The host binds a review to the targets it handed out, so `reviewed` may be
* left out. An entry that is there and names another attempt or another tree
* is refused; a slip in copying the digest is ignored.
*/
function reviewedProblems(raw, targets) {
	if (raw !== void 0 && raw !== null && !Array.isArray(raw)) return ["reviewed must be a list when it is given (it may be left out)"];
	const reviewed = Array.isArray(raw) ? raw : [];
	const problems = [];
	for (const target of targets) {
		const hit = reviewed.find((r) => isRecord$2(r) && r["role"] === target.role);
		if (isRecord$2(hit)) problems.push(...reviewedEchoProblems(hit, target));
	}
	return problems;
}
const CLAIM_STATUSES = [
	"supported",
	"unsupported",
	"unclear"
];
function validateFactCheck(raw, expected) {
	if (!isRecord$2(raw)) return ["fact-check.json is not a JSON object"];
	const problems = [];
	problems.push(...schemaProblems(raw, "bungo-fact-check/v1"));
	problems.push(...reviewedProblems(raw["reviewed"], expected.targets));
	const claims = raw["claims"];
	if (!Array.isArray(claims)) problems.push("claims must be a list (empty when nothing is factual)");
	for (const [i, claim] of (Array.isArray(claims) ? claims : []).entries()) {
		const at = `claims[${i}]`;
		if (!isRecord$2(claim)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		if (!expected.variantIds.includes(String(claim["variant"]))) problems.push(`${at}.variant is not one of the variants`);
		if (!nonEmpty$2(claim["sentence"])) problems.push(`${at} needs the sentence it is about`);
		if (!CLAIM_STATUSES.includes(claim["status"])) problems.push(`${at}.status must be one of ${CLAIM_STATUSES.join(", ")}`);
		else if (claim["status"] === "supported" && !nonEmpty$2(claim["source"])) problems.push(`${at} is marked supported and names no source`);
	}
	return problems;
}
function validateOutline(raw) {
	if (!isRecord$2(raw)) return ["outline.json is not a JSON object"];
	const problems = [];
	problems.push(...schemaProblems(raw, "bungo-outline/v1"));
	if (!nonEmpty$2(raw["angle"])) problems.push("angle is required");
	const beats = raw["beats"];
	if (!Array.isArray(beats) || beats.length === 0) problems.push("beats must be a non-empty list");
	for (const [i, beat] of (Array.isArray(beats) ? beats : []).entries()) if (!isRecord$2(beat) || !nonEmpty$2(beat["says"])) problems.push(`beats[${i}] needs says`);
	for (const where of abolishedKeys(raw)) problems.push(`${where}: ${ABOLISHED}`);
	return problems;
}
/**
* What a round left out without a source: every gap of its material check.
* Read from the record's own `left_out` when it has one; for an older round,
* from its material check and its modules.
*/
function leftOut(record) {
	if (record.left_out) return record.left_out.gaps.length > 0 ? record.left_out : null;
	const gaps = (record.material_check ?? []).filter((c) => c.status === "gap").map((c) => c.id);
	if (gaps.length === 0) return null;
	return {
		gaps,
		because: record.modules.fill && record.fill ? "not_filled" : "fill_off"
	};
}
/**
* Where a story stands in the draft loop. `maxRounds` is the project's cap
* on rounds; null when it sets none (then no round is written at all, see
* the host).
*/
function draftState(story, maxRounds) {
	const rounds = story.records.filter((r) => r.type === "draft");
	const latest = rounds[rounds.length - 1] ?? null;
	if (!latest) return {
		rounds,
		latest,
		reaction: null,
		acceptance: null,
		next: "draft"
	};
	const after = story.records.slice(story.records.indexOf(latest) + 1);
	const human = (r) => fromPerson(r.source);
	const said = (r) => human(r) || r.source?.kind === "replay";
	const reactions = after.filter((r) => r.type === "reaction" && r.rewrite === void 0 && r.draft === latest.id && said(r) && !disowned(story, r.id));
	const acceptances = after.filter((r) => r.type === "acceptance" && r.draft === latest.id && human(r));
	const reaction = reactions[reactions.length - 1] ?? null;
	const acceptance = acceptances[acceptances.length - 1] ?? null;
	if (acceptance && (!reaction || after.indexOf(acceptance) > after.indexOf(reaction))) return {
		rounds,
		latest,
		reaction: null,
		acceptance,
		next: "accepted"
	};
	if (!reaction) return {
		rounds,
		latest,
		reaction: null,
		acceptance: null,
		next: "feel"
	};
	return {
		rounds,
		latest,
		reaction,
		acceptance: null,
		next: maxRounds !== null && rounds.length >= maxRounds ? "cap" : "draft"
	};
}
/**
* Read the person's answer to the offered directions: a number or an id
* picks one, nothing picks none, anything else is a direction of their own.
*/
function parseDirection(answer, offered) {
	const typed = answer.trim();
	if (typed === "") return { from: "none" };
	const picked = offered[/^\d+$/.test(typed) ? Number(typed) - 1 : -1] ?? offered.find((d) => d.id === typed.toLowerCase());
	if (picked) return {
		from: "reviewer",
		id: picked.id,
		label: picked.label,
		change: picked.change
	};
	return {
		from: "person",
		words: answer
	};
}
/** Read which variant the person means: its id or its number. Null when it is neither. */
function parseVariant(answer, ids) {
	const typed = answer.trim().toLowerCase();
	if (typed === "") return null;
	if (ids.includes(typed)) return typed;
	return ids[/^\d+$/.test(typed) ? Number(typed) - 1 : -1] ?? null;
}
/** A few plain words for where a reaction points, used as its voice-log direction. */
function directionLabel(direction) {
	if (direction.from === "reviewer") return direction.label;
	if (direction.from === "person") {
		const words = squash(direction.words);
		return words.length > 80 ? `${words.slice(0, 79)}…` : words;
	}
	return "no direction chosen";
}
function rewriteBrief(reaction) {
	const replay = reaction.source.kind === "replay" ? reaction.source : null;
	return {
		schema: "bungo-reaction/v1",
		reaction: reaction.id,
		round: reaction.round,
		words: reaction.words,
		direction: reaction.direction,
		...replay ? { replayed_from: replay.said_at } : {},
		note: replay ? "The words were replayed from a record of what the person said elsewhere. The person has not confirmed them. They still outrank the reviewer's notes." : "The words are the person's own, said after reading the previous round. They outrank the reviewer's notes."
	};
}
/**
* Whether a principles update is due. `threshold` is the project's; when it
* sets none bungo only reports the count and never says "due".
*/
function principlesUpdate(reactions, threshold) {
	return {
		reactions,
		threshold: threshold ?? null,
		due: threshold !== void 0 && reactions >= threshold
	};
}
/**
* A terminal name for one attempt of one run: short, unique, and readable
* enough to pick out in a list. The run id itself is too long for hc, so the
* name carries a tag and a digest of the run id; labels carry the rest.
*/
function terminalName(tag, runId, round, attempt) {
	const tail = `-${sha256(runId).slice(0, 8)}-r${round}a${attempt}`;
	return `${`b-${tag.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}`.slice(0, 32 - tail.length).replace(/-+$/, "")}${tail}`;
}
// src/core/lock.ts
/**
* Skills lock: what a skill is pinned to, how references between skills are
* recorded, and how a lock is checked against what is on disk.
*
* Closure rules:
* - Only files inside the skill's own folder count in its tree digest.
* - A reference to another skill is an edge (`skill_refs`) to that skill's own
*   lock entry. It is never inlined and it does not stop locking.
* - A reference to a non-skill file inside a configured root is listed in
*   `external_refs` with its own digest.
* - A reference that leaves every configured root, or names a skill nobody
*   registered, is a warning or an error depending on policy.
*/
const DEFAULT_LOCK_POLICY = {
	missing_skill_ref: "warn",
	out_of_root_ref: "warn"
};
const LINK = /\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
/** Relative link targets in a markdown text, without anchors. */
function scanRelativeLinks(text) {
	const out = [];
	for (const match of text.matchAll(LINK)) {
		const raw = match[1];
		if (raw === void 0) continue;
		const target = raw.split("#")[0] ?? "";
		if (target === "" || target.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
		if (!out.includes(target)) out.push(target);
	}
	return out;
}
function inside(dir, path) {
	dir = posix.normalize(dir).replace(/\/$/, "");
	path = posix.normalize(path);
	if (dir === ".") return !posix.isAbsolute(path) && path !== ".." && !path.startsWith("../");
	return path === dir || path.startsWith(`${dir}/`);
}
function buildLock(observed, options = {}) {
	const policy = options.policy ?? DEFAULT_LOCK_POLICY;
	const warnings = [];
	const problems = [];
	const byLocation = /* @__PURE__ */ new Map();
	const ids = /* @__PURE__ */ new Set();
	for (const skill of observed) {
		if (ids.has(skill.id)) throw configError("duplicate_skill", `Skill id "${skill.id}" is registered twice.`);
		ids.add(skill.id);
		byLocation.set(`${skill.source.root}\0${posix.normalize(skill.source.path)}`, skill.id);
	}
	const skills = {};
	for (const skill of [...observed].sort((a, b) => a.id < b.id ? -1 : 1)) {
		const entryFile = skill.files.find((f) => f.path === skill.entry);
		if (!entryFile) throw configError("missing_entry", `Skill "${skill.id}" has no entry file "${skill.entry}". The entry must resolve to a regular file.`);
		const here = posix.normalize(skill.source.path);
		const skillRefs = /* @__PURE__ */ new Set();
		const external = /* @__PURE__ */ new Map();
		const unresolved = /* @__PURE__ */ new Set();
		for (const file of skill.files) {
			if (file.text === void 0) continue;
			for (const target of scanRelativeLinks(file.text)) {
				const resolved = posix.normalize(posix.join(here, posix.dirname(file.path), target));
				if (inside(here, resolved)) {
					const rel = posix.relative(here, resolved);
					if (!skill.files.some((f) => f.path === rel)) {
						unresolved.add(target);
						warnings.push(`${skill.id}: "${target}" in ${file.path} is not in the locked skill files.`);
					}
					continue;
				}
				if (resolved === ".." || resolved.startsWith("../")) {
					unresolved.add(target);
					const message = `${skill.id}: "${target}" in ${file.path} points outside root "${skill.source.root}".`;
					if (policy.out_of_root_ref === "error") problems.push(message);
					else warnings.push(message);
					continue;
				}
				let owner;
				for (const [location, id] of byLocation) {
					const [root, dir] = location.split("\0");
					if (root === skill.source.root && dir !== void 0 && inside(dir, resolved)) owner = id;
				}
				if (owner !== void 0) {
					if (owner !== skill.id) skillRefs.add(owner);
					const referenced = observed.find((s) => s.id === owner);
					if (!referenced?.files.some((f) => posix.join(referenced.source.path, f.path) === resolved)) warnings.push(`${skill.id}: "${target}" in ${file.path} is not in the locked files of "${owner}".`);
					continue;
				}
				if (posix.basename(resolved) === "SKILL.md") {
					unresolved.add(target);
					const message = `${skill.id}: "${target}" in ${file.path} points at a skill that is not registered.`;
					if (policy.missing_skill_ref === "error") problems.push(message);
					else warnings.push(message);
					continue;
				}
				external.set(resolved, options.digestOf ? options.digestOf(skill.source.root, resolved) : null);
			}
			for (const [name, id] of Object.entries(options.nameAliases ?? {})) {
				if (id === skill.id || !file.text.includes(`\`${name}\``)) continue;
				if (ids.has(id)) skillRefs.add(id);
				else {
					unresolved.add(name);
					const message = `${skill.id}: names "${name}" (alias of "${id}"), which is not registered.`;
					if (policy.missing_skill_ref === "error") problems.push(message);
					else warnings.push(message);
				}
			}
		}
		for (const [path, digest] of external) if (digest === null) warnings.push(`${skill.id}: referenced file "${path}" was not found.`);
		const files = skill.files.map((f) => ({
			path: f.path,
			size: f.size,
			sha256: f.sha256
		})).sort((a, b) => a.path < b.path ? -1 : 1);
		skills[skill.id] = {
			axis: skill.axis,
			removable: skill.removable,
			source: skill.source,
			entry: skill.entry,
			skill_sha256: entryFile.sha256,
			tree_sha256: treeDigest(files),
			files,
			skill_refs: [...skillRefs].sort(),
			external_refs: [...external].map(([path, sha]) => ({
				path,
				sha256: sha
			})).sort((a, b) => a.path < b.path ? -1 : 1),
			unresolved_refs: [...unresolved].sort()
		};
	}
	if (problems.length > 0) throw configError("lock_reference_policy", problems.join(" "), problems);
	return {
		lock: {
			schema: "bungo-skills-lock/v1",
			written_by: "bungo lock",
			policy,
			skills
		},
		warnings
	};
}
/**
* Compare a lock with what is on disk now. Only the ids in `only` are checked
* when it is given; otherwise every locked skill is checked.
*/
function verifyLock(lock, observed, only) {
	const drift = [];
	const found = new Map(observed.map((s) => [s.id, s]));
	const wanted = only ?? Object.keys(lock.skills);
	for (const id of wanted) {
		const entry = lock.skills[id];
		if (!entry) {
			drift.push({
				id,
				kind: "not_locked",
				detail: "No lock entry. Run `bungo lock` and review the diff."
			});
			continue;
		}
		const now = found.get(id);
		if (!now) {
			drift.push({
				id,
				kind: "missing_source",
				detail: `Source ${entry.source.root}:${entry.source.path} was not found.`
			});
			continue;
		}
		if (entry.source.kind === "git" && now.source.kind === "git" && entry.source.commit !== now.source.commit) drift.push({
			id,
			kind: "source_changed",
			detail: `Locked commit ${entry.source.commit}, checkout is at ${now.source.commit}.`
		});
		const files = now.files.map((f) => ({
			path: f.path,
			size: f.size,
			sha256: f.sha256
		}));
		const entryFile = files.find((f) => f.path === entry.entry);
		if (!entryFile || entryFile.sha256 !== entry.skill_sha256) drift.push({
			id,
			kind: "entry_changed",
			detail: `${entry.entry} does not match the locked sha256.`
		});
		if (treeDigest(files) !== entry.tree_sha256) {
			const before = new Map(entry.files.map((f) => [f.path, f.sha256]));
			const after = new Map(files.map((f) => [f.path, f.sha256]));
			const changed = /* @__PURE__ */ new Set();
			for (const [path, sha] of after) if (before.get(path) !== sha) changed.add(path);
			for (const path of before.keys()) if (!after.has(path)) changed.add(path);
			drift.push({
				id,
				kind: "tree_changed",
				detail: `Changed files: ${[...changed].sort().join(", ")}`
			});
		}
	}
	return drift;
}
/** Follow `skill_refs` edges from the selected skills. Each skill keeps its own lock entry. */
function skillClosure(lock, selected) {
	const seen = new Set(selected);
	const referenced = [];
	const missing = [];
	const warnings = [];
	const queue = [...selected];
	while (queue.length > 0) {
		const id = queue.shift();
		const entry = lock.skills[id];
		if (!entry) {
			if (!missing.includes(id)) missing.push(id);
			continue;
		}
		for (const ref of entry.skill_refs) {
			if (seen.has(ref)) continue;
			seen.add(ref);
			referenced.push(ref);
			queue.push(ref);
		}
	}
	const missingSelected = selected.filter((id) => !lock.skills[id]);
	if (missingSelected.length > 0) throw conflict("skill_not_locked", `Selected skills have no lock entry: ${missingSelected.join(", ")}. Run \`bungo lock\` and review the diff.`, missingSelected);
	const missingRefs = missing.filter((id) => !selected.includes(id));
	if (missingRefs.length > 0) {
		const message = `Referenced skills have no lock entry: ${missingRefs.join(", ")}.`;
		if (lock.policy.missing_skill_ref === "error") throw conflict("referenced_skill_not_locked", message, missingRefs);
		warnings.push(message);
	}
	return {
		selected: [...selected],
		referenced: referenced.filter((id) => lock.skills[id]),
		missing: missingRefs,
		warnings
	};
}
function lockedInfo(lock) {
	const out = {};
	for (const [id, entry] of Object.entries(lock?.skills ?? {})) out[id] = {
		axis: entry.axis,
		removable: entry.removable,
		tree_sha256: entry.tree_sha256
	};
	return out;
}
function parseLock(raw, where) {
	const lock = raw;
	if (!lock || lock.schema !== "bungo-skills-lock/v1" || typeof lock.skills !== "object" || lock.skills === null) throw configError("invalid_lock", `${where}: not a bungo skills lock (schema "bungo-skills-lock/v1").`);
	return {
		...lock,
		policy: lock.policy ?? DEFAULT_LOCK_POLICY
	};
}
// src/core/rewrite.ts
/** The file the rewrite step hands in. */
const SCRIPT_FILE = "script.json";
/** The file the align step hands in. */
const ALIGNMENT_FILE = "alignment.json";
/** The shape of a script, as the agents are told it. */
const REWRITE_SCRIPT_SHAPE = "{\n  \"schema\": \"bungo-script/v1\",\n  \"goal_ref\": \"<the id of the goal the script is for>\",\n  \"scenes\": [\n    {\n      \"id\": \"scene-1\",\n      \"picture\": \"<what the viewer sees>\",\n      \"voiceover\": \"<the words spoken over it>\",\n      \"timing_seconds\": \"<how long it lasts, in seconds, as a number>\",\n      \"on_screen\": \"<text shown on screen, or null>\"\n    }\n  ]\n}";
/** The shape of an alignment, as the agents are told it. */
const ALIGNMENT_SHAPE = "{\n  \"schema\": \"bungo-alignment/v1\",\n  \"goal_ref\": \"<the id of the goal the rewrite is for>\",\n  \"voice\": {\n    \"fit\": \"<yes|partly|no>\",\n    \"notes\": \"<short>\",\n    \"markers\": [\n      {\n        \"marker\": \"<diction, rhythm, sentence shape or device>\",\n        \"found\": \"<the exact span in the script it rests on, or null>\",\n        \"note\": \"<short>\"\n      }\n    ]\n  },\n  \"goal\": { \"fit\": \"<yes|partly|no>\", \"notes\": \"<short>\" },\n  \"facts\": {\n    \"kept\": [\"<a fact-locked number or claim, as written in the script>\"],\n    \"missing\": [\"<a fact-locked number or claim the script dropped>\"],\n    \"invented\": [\"<a claim the script states that the material does not source>\"]\n  },\n  \"visuals\": { \"mismatches\": [\"<a visual direction the words contradict, or an on-screen text nobody says or shows>\"] },\n  \"left_out\": [\"<a gap the script left out, by claim id>\"]\n}";
function isRecord$1(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function nonEmpty$1(value) {
	return typeof value === "string" && value.trim().length > 0;
}
function fitOf(value) {
	return value === "yes" || value === "partly" || value === "no" ? value : null;
}
/**
* The shape problems of a script, before any check against the base or the
* material. A script with no scenes is not a script.
*/
function validateScript(raw, goalId) {
	const problems = [];
	if (!isRecord$1(raw)) return ["script.json is not a JSON object"];
	if (raw["schema"] !== "bungo-script/v1") problems.push("script schema must be bungo-script/v1");
	if (raw["goal_ref"] !== goalId) problems.push("script goal_ref must name the goal it is for");
	const scenes = raw["scenes"];
	if (!Array.isArray(scenes) || scenes.length === 0) {
		problems.push("script needs at least one scene");
		return problems;
	}
	for (const [i, scene] of scenes.entries()) {
		if (!isRecord$1(scene)) {
			problems.push(`scenes[${i}] is not an object`);
			continue;
		}
		if (!nonEmpty$1(scene["id"])) problems.push(`scenes[${i}] needs an id`);
		if (!nonEmpty$1(scene["picture"])) problems.push(`scenes[${i}] needs a picture`);
		if (!nonEmpty$1(scene["voiceover"])) problems.push(`scenes[${i}] needs a voiceover`);
		const timing = scene["timing_seconds"];
		if (typeof timing !== "string" && typeof timing !== "number") problems.push(`scenes[${i}] needs timing_seconds`);
		else if (typeof timing === "number" && !Number.isFinite(timing)) problems.push(`scenes[${i}] needs timing_seconds`);
		else if (typeof timing === "string" && timing.trim().length === 0) problems.push(`scenes[${i}] needs timing_seconds`);
		if (scene["on_screen"] !== null && scene["on_screen"] !== void 0 && typeof scene["on_screen"] !== "string") problems.push(`scenes[${i}] on_screen must be text or null`);
	}
	return problems;
}
/**
* The shape problems of an alignment. Whether its voice markers are really
* in the script, and whether its facts are really kept, is checked by the
* host after this, against its own copy of the script.
*/
function validateAlignment(raw, goalId) {
	const problems = [];
	if (!isRecord$1(raw)) return ["alignment.json is not a JSON object"];
	if (raw["schema"] !== "bungo-alignment/v1") problems.push("alignment schema must be bungo-alignment/v1");
	if (raw["goal_ref"] !== goalId) problems.push("alignment goal_ref must name the goal it is for");
	const voice = raw["voice"];
	if (!isRecord$1(voice)) problems.push("alignment needs a voice verdict");
	else {
		if (fitOf(voice["fit"]) === null) problems.push("voice fit must be yes, partly or no");
		if (!nonEmpty$1(voice["notes"])) problems.push("voice needs notes");
		if (!Array.isArray(voice["markers"])) problems.push("voice needs markers, even when it has none");
		else for (const [i, marker] of voice["markers"].entries()) if (!isRecord$1(marker) || !nonEmpty$1(marker["marker"])) problems.push(`voice markers[${i}] needs a marker`);
		else if (marker["found"] !== null && marker["found"] !== void 0 && typeof marker["found"] !== "string") problems.push(`voice markers[${i}] found must be text or null`);
	}
	const goal = raw["goal"];
	if (!isRecord$1(goal) || fitOf(goal["fit"]) === null) problems.push("alignment needs a goal fit of yes, partly or no");
	else if (!nonEmpty$1(goal["notes"])) problems.push("goal needs notes");
	const facts = raw["facts"];
	if (!isRecord$1(facts)) problems.push("alignment needs facts");
	else for (const key of [
		"kept",
		"missing",
		"invented"
	]) if (!Array.isArray(facts[key]) || !facts[key].every((v) => typeof v === "string")) problems.push(`facts.${key} must be a list of text`);
	const visuals = raw["visuals"];
	if (!isRecord$1(visuals) || !Array.isArray(visuals["mismatches"])) problems.push("visuals needs mismatches, even when there are none");
	if (!Array.isArray(raw["left_out"]) || !raw["left_out"].every((v) => typeof v === "string")) problems.push("left_out must be a list of claim ids");
	return problems;
}
/** The scenes of a script, as the host holds them. */
function scenesOf(raw) {
	if (!isRecord$1(raw) || !Array.isArray(raw["scenes"])) return [];
	return raw["scenes"].filter((scene) => isRecord$1(scene) && typeof scene["id"] === "string" && typeof scene["picture"] === "string" && typeof scene["voiceover"] === "string" && (typeof scene["timing_seconds"] === "string" || typeof scene["timing_seconds"] === "number")).map((scene) => ({
		...scene,
		timing_seconds: String(scene["timing_seconds"])
	}));
}
/** The voiceover of a script, one scene after another, for looking quotes up in. */
function scriptText(script) {
	return script.scenes.map((scene) => `${scene.picture}\n${scene.voiceover}\n${scene.on_screen ?? ""}`).join("\n");
}
/** The markers of an alignment, as the host holds them. */
function markersOf(raw) {
	if (!isRecord$1(raw) || !isRecord$1(raw["voice"]) || !Array.isArray(raw["voice"]["markers"])) return [];
	return raw["voice"]["markers"].filter((marker) => isRecord$1(marker) && typeof marker["marker"] === "string" && (marker["found"] === null || marker["found"] === void 0 || typeof marker["found"] === "string"));
}
/**
* A number token in a text: a figure with its unit or scale, the way a
* fact-locked number is written (550 AU, 10 km, 100 billion, $2M). A bare
* number on its own is not a locked number.
*/
const NUMBER_TOKEN = /-?\d[\d,]*(\.\d+)?\s*(AU|km|billion|million|trillion|%|light-years|years|seconds|minutes)/gi;
/** A money figure: $2M, $40 billion. */
const MONEY_TOKEN = /\$\d[\d,]*(\.\d+)?\s*(billion|million|M|B)?\b/gi;
function numberTokens(text) {
	const found = /* @__PURE__ */ new Map();
	for (const match of text.matchAll(MONEY_TOKEN)) {
		if (match.index === void 0) continue;
		found.set(match[0].trim(), {
			start: match.index,
			end: match.index + match[0].length
		});
	}
	for (const match of text.matchAll(NUMBER_TOKEN)) {
		if (match.index === void 0) continue;
		const start = match.index;
		const end = start + match[0].length;
		if ([...found.values()].some((span) => start >= span.start && end <= span.end)) continue;
		found.set(match[0].trim(), {
			start,
			end
		});
	}
	return [...found.entries()].sort((a, b) => a[1].start - b[1].start).map(([token]) => token);
}
/**
* What the host can check mechanically about a rewrite's facts, from its
* own copies of the script, the base and the material. A locked number is a
* number token the base states and the material states too: the script must
* keep it. A number token the script states that neither the base nor the
* material states is invented by the script. Nothing here knows any
* particular claim; the claims are whatever the material and the base say.
*/
function checkScriptFacts(input) {
	const inBase = new Set(numberTokens(input.base));
	const inMaterial = new Set(numberTokens(input.material));
	const locked = [...inBase].filter((token) => inMaterial.has(token));
	const inScript = new Set(numberTokens(input.script));
	return {
		kept: locked.filter((token) => inScript.has(token)),
		missing: locked.filter((token) => !inScript.has(token)),
		invented: [...inScript].filter((token) => !inBase.has(token) && !inMaterial.has(token))
	};
}
/**
* Which of an alignment's voice markers the host could find in its own copy
* of the script. A marker whose span is null is not a claim about the text;
* a marker whose span the host cannot find is reported as rejected, the way
* a review's line references are.
*/
function checkVoiceMarkers(input) {
	const found = [];
	const missing = [];
	for (const marker of input.markers) {
		if (marker.found === null || marker.found === void 0) continue;
		if (quotedInMaterial(input.script, marker.found)) found.push(marker);
		else missing.push(marker);
	}
	return {
		found,
		missing
	};
}
/** The two steps of a rewrite, and how the host runs them. The style and the person to align to are words in the packet, not in the task: the defs stay the same for every rewrite. */
const REWRITE_STEPS = [{
	id: "rewrite",
	module: "rewrite",
	stage: "script",
	role: "writer",
	kind: "content",
	task: "Rewrite the base copy into a full script in the style the person asked for (see the Rewrite section of this packet). Write scenes with a picture, a voiceover, timing and on-screen text. When the packet hands you a previous script instead of a draft variant, start from that script: change only what the person asked to change, and keep everything else, including the voiceover where they asked for no change. Keep every fact the material explains, as written; leave out anything the material does not source, and never restate a claim the material says is wrong. Keep the base's words where the person did not ask to change them: the base is the piece's own starting text. When a person to align to is named, write in their voice — their diction, rhythm, sentence shape and devices, as the composed voice skill describes them — and name the markers you are writing to, so the alignment step can check them.",
	required: [SCRIPT_FILE],
	optional: ["notes.md"],
	shape: REWRITE_SCRIPT_SHAPE,
	network: false
}, {
	id: "align",
	module: "rewrite",
	stage: "script",
	role: "reviewer",
	kind: "review",
	task: "Check the rewritten script against the goal, the material and the base. You run in your own context and you are never its author. First, voice: does it read in the voice of the person named for alignment? Name concrete markers — diction, rhythm, sentence shape, devices — and quote the exact span in the script each marker rests on. Say plainly when a marker rests on no composed voice skill, so it stays unconfirmed. Then the goal, then the facts: every fact-locked number the material explains must be kept, as written; a claim the material says is wrong must not reappear; a claim the material does not source is invented. List every gap the script left out, by claim id. Last, visuals, secondary: each scene's visual direction must agree with its words, and an on-screen text is either spoken or flagged screen-only. A mismatch is a note, not a refusal.",
	required: [ALIGNMENT_FILE],
	optional: ["notes.md"],
	shape: ALIGNMENT_SHAPE,
	network: false
}];
/** The step def of a rewrite step, or undefined for a draft step. */
function rewriteStep(id) {
	return REWRITE_STEPS.find((step) => step.id === id);
}
/** A rewrite record before its runs are done. */
function newRewriteRecord(input) {
	return {
		type: "rewrite",
		id: input.id,
		style: input.style,
		align_to: input.alignTo,
		base: input.base,
		script: null,
		alignment: null,
		runs: [],
		evidence: `story-roadmap/runs/${input.id}`
	};
}
/**
* The person's latest reaction to a rewrite, when it was said after the
* rewrite and is still unanswered: the words the next rewrite from that
* rewrite answers (D-36, D-37). A reaction recorded before the rewrite, or
* one that is not the person's own, does not count.
*/
function latestReactionToRewrite(story, rewriteId) {
	const index = story.records.findIndex((r) => r.type === "rewrite" && r.id === rewriteId);
	if (index === -1) return null;
	const reactions = story.records.slice(index + 1).filter((r) => r.type === "reaction" && r.rewrite === rewriteId && fromPerson(r.source));
	return reactions[reactions.length - 1] ?? null;
}
// src/core/limits.ts
/**
* Every hard limit the host checks on what a draft step or the extractor of
* `bungo feel` hands in, in one table, rendered into that step's prompt from
* the same constants the validators use. An agent that is held to a number
* is told the number: "keep it short" is not a limit anyone can meet on
* purpose. A test reads the constants exported by the validators' modules
* and fails when one is missing here or when a prompt does not state it.
*/
const LIMITS = [
	{
		name: "DEFAULT_CANDIDATE_LIMITS",
		values: [DEFAULT_CANDIDATE_LIMITS.maxFileBytes, DEFAULT_CANDIDATE_LIMITS.maxFiles],
		steps: [
			...DRAFT_STEP_IDS,
			"feel",
			"reframe"
		],
		text: `Each file you hand in: at most ${DEFAULT_CANDIDATE_LIMITS.maxFileBytes} bytes; at most ${DEFAULT_CANDIDATE_LIMITS.maxFiles} files in all.`
	},
	{
		name: "MAX_CARD_LINE",
		values: [400],
		steps: ["brief"],
		text: `\`reader.who\`, \`reader.basis\`, and every line of \`reader.knows\` and \`reader.takeaways\`: at most 400 characters each. \`basis\` is two or three short sentences, not a paragraph.`
	},
	{
		name: "BRIEF_BOUNDS",
		values: [
			BRIEF_BOUNDS.knows.min,
			BRIEF_BOUNDS.knows.max,
			BRIEF_BOUNDS.takeaways.min,
			BRIEF_BOUNDS.takeaways.max,
			BRIEF_BOUNDS.claims.max
		],
		steps: ["brief"],
		text: `\`reader.knows\`: ${BRIEF_BOUNDS.knows.min} to ${BRIEF_BOUNDS.knows.max} lines. \`reader.takeaways\`: ${BRIEF_BOUNDS.takeaways.min} to ${BRIEF_BOUNDS.takeaways.max} lines. \`claims\`: at most ${BRIEF_BOUNDS.claims.max}.`
	},
	{
		name: "MAX_CLAIM_TEXT",
		values: [400],
		steps: ["brief"],
		text: `\`claim\`, \`missing\` and \`get\` of a claim: at most 400 characters each.`
	},
	{
		name: "MAX_ITEM_ID",
		values: [24],
		steps: [
			"brief",
			"fill",
			"write",
			"review"
		],
		text: `Every \`id\` you make up: lowercase letters, digits and "-", starting with a letter or a digit, at most 24 characters.`
	},
	{
		name: "MIN_SOURCE_QUOTE",
		values: [6],
		steps: [
			"brief",
			"fill",
			"recheck",
			"review"
		],
		text: `Every \`quote\` you cite from a file holds at least 6 characters, not counting whitespace. A shorter one is not looked up and counts as no passage.`
	},
	{
		name: "FILL_BOUNDS",
		values: [
			FILL_BOUNDS.sources.max,
			FILL_BOUNDS.passages.max,
			FILL_BOUNDS.quote.max
		],
		steps: ["fill"],
		text: `At most ${FILL_BOUNDS.sources.max} sources in all, ${FILL_BOUNDS.passages.max} passages for one gap, and ${FILL_BOUNDS.quote.max} characters for one passage.`
	},
	{
		name: "MAX_FILL_NOTE",
		values: [600],
		steps: ["fill", "recheck"],
		text: `\`where\` and \`note\` of the fill step, and \`missing\` of the re-check: at most 600 characters each.`
	},
	{
		name: "MAX_SOURCE_TITLE",
		values: [300],
		steps: ["fill"],
		text: `A source's \`title\`: at most 300 characters.`
	},
	{
		name: "VARIANTS",
		values: [VARIANTS.min, VARIANTS.max],
		steps: ["write"],
		text: `\`variants\`: ${VARIANTS.min} to ${VARIANTS.max}, each with its own text.`
	},
	{
		name: "DIRECTIONS",
		values: [DIRECTIONS.min, DIRECTIONS.max],
		steps: ["review"],
		text: `\`directions\`: ${DIRECTIONS.min} to ${DIRECTIONS.max}.`
	},
	{
		name: "MAX_NOTE_LENGTH",
		values: [900],
		steps: ["review"],
		text: `\`principles.notes\`, \`goal.notes\`, the \`notes\` on each variant and on each bar, and each direction's \`change\`: at most 900 characters each.`
	},
	{
		name: "MAX_LABEL_LENGTH",
		values: [80],
		steps: ["review"],
		text: `A direction's \`label\`: at most 80 characters, and no two the same.`
	},
	{
		name: "MAX_READER_NOTE",
		values: [400],
		steps: ["review"],
		part: "reader",
		text: `In \`reader_value\`, every \`note\`: at most 400 characters.`
	},
	{
		name: "MIN_PARAGRAPH_START",
		values: [2],
		steps: ["review"],
		part: "reader",
		text: `In \`reader_value\`, every \`starts\`: at least 2 characters, not counting whitespace, copied from the variant.`
	},
	{
		name: "MAX_FEEDBACK_NOTE",
		values: [400],
		steps: ["review"],
		part: "feedback",
		text: `In \`feedback\`, every \`note\`: at most 400 characters.`
	},
	{
		name: "MAX_FEEDBACK_NOTE",
		values: [400],
		steps: ["review"],
		part: "reframe",
		text: `In \`reframe\`, every \`note\`: at most 400 characters.`
	},
	{
		name: "MIN_RHETORIC_LINE",
		values: [4],
		steps: ["review"],
		part: "rhetoric",
		text: `In \`rhetoric\`, every \`line\`: at least 4 characters, not counting whitespace.`
	},
	{
		name: "MAX_ENTRIES",
		values: [24],
		steps: ["feel"],
		text: `\`entries\`: at most 24.`
	},
	{
		name: "MAX_ENTRY_TEXT",
		values: [600],
		steps: ["feel"],
		text: `Every entry's \`text\`: at most 600 characters.`
	},
	{
		name: "MAX_QUESTION_LENGTH",
		values: [200],
		steps: ["feel"],
		text: `Every \`question\`: at most 200 characters.`
	},
	{
		name: "REFRAME_TERMS",
		values: [REFRAME_TERMS.min, REFRAME_TERMS.max],
		steps: ["reframe"],
		text: `\`terms\`: ${REFRAME_TERMS.min} to ${REFRAME_TERMS.max} when you propose any, none twice; or \`"reframe": "none"\` with a reason.`
	},
	{
		name: "MAX_TERM_NAME",
		values: [40],
		steps: ["reframe"],
		text: `\`term_zh\` and \`term_en\`: at most 40 characters each.`
	},
	{
		name: "MAX_MEANING",
		values: [200],
		steps: ["reframe"],
		text: `Every \`meaning\`: at most 200 characters, one plain line.`
	},
	{
		name: "MAX_SIGN",
		values: [200],
		steps: ["reframe"],
		text: `Every \`sign\`: at most 200 characters.`
	},
	{
		name: "MAX_FEEDBACK_NOTE",
		values: [400],
		steps: ["reframe"],
		text: `\`note\`: at most 400 characters.`
	}
];
/** The limits of one step, as prompt lines; empty when the step has none. */
function limitLines(step, parts = []) {
	const mine = LIMITS.filter((limit) => limit.steps.includes(step) && (limit.part === void 0 || parts.includes(limit.part)));
	if (mine.length === 0) return [];
	return [
		"## Limits the host checks",
		"",
		"The host counts these in what you hand in. One broken limit rejects the whole file, and the step is run again. Characters are counted as written, spaces and punctuation included; count before you write the file.",
		"",
		...mine.map((limit) => `- ${limit.text}`),
		""
	];
}
// src/core/packet.ts
/**
* The work packet: everything one role needs for one attempt, frozen before
* dispatch. The prompt is rendered from the packet, so the agent is told exact
* skill paths and digests instead of discovering skills on its own.
*/
function standardUse(role, scores) {
	if (scores) return "score";
	if (role.kind === "content" && role.contract === "draft") return "meet";
	if (role.kind === "content" && role.contract === "research") return "evidence";
	return "know";
}
function buildPacket(input) {
	const identity = {
		run_id: input.runId,
		round: input.round,
		attempt: input.attempt,
		nonce: input.nonce
	};
	const packet = {
		schema: "bungo-work-packet/v1",
		identity: {
			...identity,
			attempt_id: attemptId(identity)
		},
		story: input.story,
		stage: input.stage,
		role: input.role.id,
		task: input.role.task,
		expected_revision: input.expectedRevision,
		route: {
			kind: input.route.kind,
			model: input.route.model,
			effort: input.route.effort,
			...input.route.permission_mode !== void 0 ? { permission_mode: input.route.permission_mode } : {}
		},
		skills: input.skills,
		hard_rules: input.composition.hard_rules.map((r) => ({
			id: r.id,
			text: r.text
		})),
		goal: input.goal ? {
			id: input.goal.id,
			answers: input.goal.answers,
			recorded_at: input.goal.recorded_at
		} : null,
		...input.topic !== void 0 ? { topic: input.topic } : {},
		...input.genre !== void 0 ? { genre: input.genre } : {},
		inputs: input.inputs,
		inputs_sha256: input.inputsSha256,
		review_targets: input.reviewTargets,
		...input.standard ? { standard: {
			sha256: input.standard.sha256,
			title: input.standard.view.title,
			bars: input.standard.view.bars,
			use: standardUse(input.role, input.standard.scores),
			input: input.standard.input
		} } : {},
		...input.revision ? { revision: input.revision } : {},
		permissions: {
			write_root: input.candidateDir,
			ledger_write: false,
			approval_write: false,
			publish: false,
			subagents: false
		},
		output: {
			dir: input.candidateDir,
			result: RESULT_FILE,
			required: [...input.role.required],
			optional: [...input.role.optional]
		},
		gates: [...input.role.kind === "content" ? [{
			id: CORE_GATE_INDEPENDENT_REVIEW,
			source: "core"
		}] : [], ...input.composition.added_gates.map((id) => ({
			id,
			source: "config"
		}))]
	};
	return {
		packet,
		package_sha256: digestJson(packet)
	};
}
/** A setup packet has the same shape and the same limits as any other packet. */
function buildSetupPacket(input) {
	const identity = {
		run_id: input.runId,
		round: input.round,
		attempt: input.attempt,
		nonce: input.nonce
	};
	const packet = {
		schema: "bungo-work-packet/v1",
		identity: {
			...identity,
			attempt_id: attemptId(identity)
		},
		story: null,
		stage: SETUP_SCOPE,
		setup_task: input.task.id,
		role: input.task.role,
		task: input.task.task,
		expected_revision: 0,
		route: {
			kind: input.route.kind,
			model: input.route.model,
			effort: input.route.effort,
			...input.route.permission_mode !== void 0 ? { permission_mode: input.route.permission_mode } : {}
		},
		skills: input.skills,
		hard_rules: input.hardRules.map((r) => ({
			id: r.id,
			text: r.text
		})),
		goal: input.goal,
		...input.genre !== void 0 ? { genre: input.genre } : {},
		...input.scope ? { scope: input.scope } : {},
		...input.earlier ? { earlier: input.earlier } : {},
		inputs: input.inputs,
		inputs_sha256: digestJson(input.inputs),
		review_targets: input.reviewTargets,
		permissions: {
			write_root: input.candidateDir,
			ledger_write: false,
			approval_write: false,
			publish: false,
			subagents: false
		},
		output: {
			dir: input.candidateDir,
			result: RESULT_FILE,
			required: [...input.task.required],
			optional: [...input.task.optional]
		},
		gates: input.task.kind === "content" ? [{
			id: CORE_GATE_INDEPENDENT_REVIEW,
			source: "core"
		}] : []
	};
	return {
		packet,
		package_sha256: digestJson(packet)
	};
}
/**
* The packet of one step of a draft round. Same shape and same limits as any
* other packet; `attempt` counts attempts of this step in this round.
*/
function buildDraftPacket(input) {
	const identity = {
		run_id: input.runId,
		round: input.round,
		attempt: input.attempt,
		nonce: input.nonce
	};
	const packet = {
		schema: "bungo-work-packet/v1",
		identity: {
			...identity,
			attempt_id: attemptId(identity)
		},
		story: input.story,
		stage: input.step.stage,
		role: input.step.role,
		task: input.step.task,
		expected_revision: input.expectedRevision,
		route: {
			kind: input.route.kind,
			model: input.route.model,
			effort: input.route.effort,
			...input.route.permission_mode !== void 0 ? { permission_mode: input.route.permission_mode } : {}
		},
		skills: input.skills,
		hard_rules: input.hardRules.map((r) => ({
			id: r.id,
			text: r.text
		})),
		goal: input.goal,
		topic: input.topic,
		genre: input.genre,
		draft: input.draft,
		inputs: input.inputs,
		inputs_sha256: digestJson(input.inputs),
		review_targets: input.reviewTargets,
		...input.standard && (input.step.id === "write" || input.step.id === "review") ? { standard: {
			sha256: input.standard.sha256,
			title: input.standard.view.title,
			bars: input.standard.view.bars,
			use: input.step.id === "review" ? "notes" : "aim",
			input: input.standard.input
		} } : {},
		permissions: {
			write_root: input.candidateDir,
			ledger_write: false,
			approval_write: false,
			publish: false,
			subagents: false
		},
		output: {
			dir: input.candidateDir,
			result: RESULT_FILE,
			required: [...input.step.required],
			optional: [...input.step.optional]
		},
		gates: input.step.kind === "content" ? [{
			id: CORE_GATE_INDEPENDENT_REVIEW,
			source: "core"
		}] : []
	};
	return {
		packet,
		package_sha256: digestJson(packet)
	};
}
/** What the extractor of `bungo feel` is asked to do. Process only: nothing here says what a reaction should hold. */
const EXTRACTOR_TASK = "Read what the person said about the round of drafts, in their own words, and propose what it comes down to in the five fields below. You propose and the person decides: they keep, reword or delete every entry, and nothing you write is recorded as their words. Take only what their words hold. Every entry quotes the exact span it comes from; an entry without a span in their words is rejected. Do not complete a thought they left open, do not fill in what they say they have not seen, and do not judge the drafts yourself. For each field their words hold nothing for, ask one short question they can answer in a line or skip. Write entries and questions in the language the person wrote in.";
/** The packet of the extractor. Same shape and same limits as any other packet. */
function buildFeelPacket(input) {
	const identity = {
		run_id: input.runId,
		round: input.round,
		attempt: input.attempt,
		nonce: input.nonce
	};
	const packet = {
		schema: "bungo-work-packet/v1",
		identity: {
			...identity,
			attempt_id: attemptId(identity)
		},
		story: input.story,
		stage: FEEL_SCOPE,
		role: FEEL_ROLE,
		task: EXTRACTOR_TASK,
		expected_revision: input.expectedRevision,
		route: {
			kind: input.route.kind,
			model: input.route.model,
			effort: input.route.effort,
			...input.route.permission_mode !== void 0 ? { permission_mode: input.route.permission_mode } : {}
		},
		skills: input.skills,
		hard_rules: [],
		goal: null,
		topic: input.topic,
		genre: input.genre,
		feel: input.feel,
		inputs: input.inputs,
		inputs_sha256: digestJson(input.inputs),
		review_targets: [],
		permissions: {
			write_root: input.candidateDir,
			ledger_write: false,
			approval_write: false,
			publish: false,
			subagents: false
		},
		output: {
			dir: input.candidateDir,
			result: RESULT_FILE,
			required: ["feedback.json"],
			optional: ["notes.md"]
		},
		gates: []
	};
	return {
		packet,
		package_sha256: digestJson(packet)
	};
}
/**
* What the reframer is asked to do. Process only: which term fits is its
* judgement and the person's call; the bank is data in its prompt.
*/
const REFRAMER_TASK = `Read the person's words below and decide whether a part of them says how the piece should feel or read in open, vague words that name no technique ("make it grab people", "warmer", "not so flat"). That judgement is yours; bungo has no list of what counts as vague. If nothing in them is vague, say so: "reframe": "none" with one of the reasons (${NOTHING_REASONS.join(", ")}), and propose nothing. Otherwise propose 2 to 4 named terms from literary craft, rhetoric or visual design that say what those words could mean. Try the term bank below first. Offer a term outside the bank only when no bank term fits, and flag it \`new\`. Every term quotes the exact span of the person's words it names; a term without a span in their words is rejected. Name the term in Traditional Chinese first, with the English name its field uses alongside, and give one plain line of what it would mean here, in the language the person wrote in. When one span could be two or three different devices, give those as the candidates, each with a short sign that tells it apart from the others. Do not complete a thought the person left open, do not decide what effect the piece should have, do not pick a technique principle, and do not write or judge copy. You propose; the person keeps, rewords or drops each term, and nothing is kept unless they do.`;
/** The packet of the reframer. Same shape and same limits as any other packet. */
function buildReframePacket(input) {
	const identity = {
		run_id: input.runId,
		round: input.round,
		attempt: input.attempt,
		nonce: input.nonce
	};
	const packet = {
		schema: "bungo-work-packet/v1",
		identity: {
			...identity,
			attempt_id: attemptId(identity)
		},
		story: input.story,
		stage: FEEL_SCOPE,
		role: REFRAME_ROLE,
		task: REFRAMER_TASK,
		expected_revision: input.expectedRevision,
		route: {
			kind: input.route.kind,
			model: input.route.model,
			effort: input.route.effort,
			...input.route.permission_mode !== void 0 ? { permission_mode: input.route.permission_mode } : {}
		},
		skills: input.skills,
		hard_rules: [],
		goal: null,
		topic: input.topic,
		genre: input.genre,
		reframe: input.reframe,
		inputs: input.inputs,
		inputs_sha256: digestJson(input.inputs),
		review_targets: [],
		permissions: {
			write_root: input.candidateDir,
			ledger_write: false,
			approval_write: false,
			publish: false,
			subagents: false
		},
		output: {
			dir: input.candidateDir,
			result: RESULT_FILE,
			required: ["reframe.json"],
			optional: ["notes.md"]
		},
		gates: []
	};
	return {
		packet,
		package_sha256: digestJson(packet)
	};
}
/** Where the words a reframer reads come from, in a few words. */
function reframeFromText(from) {
	const source = from.source;
	switch (source.kind) {
		case "feel": return `what the person said about draft round ${source.round}`;
		case "goal": return source.from === "story" ? "the person's goal for this piece" : "the project's default goal, in the person's words";
		case "direction": return `a note of the person's about this piece, attached as material \`${source.material}\``;
	}
}
/** The bank, as the reframer's prompt lists it: by category, each term with its id, meaning and hints. */
function bankLines() {
	const lines = [];
	for (const category of TERM_CATEGORIES) {
		lines.push(`### ${category.zh} (${category.en}) — category \`${category.id}\``, "");
		for (const term of TERM_BANK.filter((t) => t.category === category.id)) lines.push(`- \`${term.id}\` ${termText(term)}: ${term.meaning} / ${term.meaning_en} — hints: ${term.hints.map((h) => `「${h}」`).join("")}`);
		lines.push("");
	}
	return lines;
}
/** What the reframer is told about the words, the bank and how it is checked. */
function reframerSection(reframe) {
	const lines = [`## The person's words: ${reframeFromText(reframe)}`, ""];
	for (const part of reframe.parts) {
		if (reframe.parts.length > 1) lines.push(`\`${part.part}\`:`);
		lines.push(...quoted(part.text), "");
	}
	lines.push(`These are the person's own words (input \`${reframe.input}\`); quote from them exactly. Nothing else is their words.`, "", "## The term bank", "", `The bank is also the input \`${reframe.bank}\`. The hints are phrases a person might use for a term: they are hints for you, not rules, and nobody matches them against anything.`, "", ...bankLines(), "## How a proposal is checked", "", "- `origin: \"bank\"`: give the term's `bank_id`, and copy its `term_zh` and `term_en` exactly as the bank has them. A bank term under other names is rejected; it is not read as a new one.", "- `origin: \"new\"`: only when no bank term fits. Give its `category` (one of the ids above), the Traditional Chinese term and the English name its field uses. A term the bank already has under either name is rejected as `new`. It is shown and stored as new everywhere, so the person knows it is your term and not the bank's.", "- `quote`: the exact span of the person's words the term names, copied character for character. The host looks it up and rejects a term whose span is not there.", "- `meaning`: one plain line, in the language the person wrote in: what the term would mean for this piece. Say what they might have meant; do not add a feeling they did not have.", "- `sign`: only when you give two or three candidates for one span: what tells this one apart.", `- Nothing to reframe: \`"reframe": "none"\` with \`reason\` ${NOTHING_REASONS.map((r) => `\`${r}\` (${NOTHING_TEXT[r]})`).join(", ")}, and a short \`note\`.`, "- A term about a picture names how the person wants it to look. bungo writes copy; what is not copy becomes a note for whoever makes the picture. Propose it all the same when it is what their words mean.", "");
	return lines;
}
/** The confirmed terms, as the write and review steps are told about them. */
function reframeSection(reframe, step) {
	const lines = [
		"## How the person wants it to feel, in named terms",
		"",
		`The person confirmed these terms for their own words (input \`${reframe.input}\`). Each names a span of what they said; the span is their words, the term is a name for it they agreed to. Their words come first: the term is how to read them, not a replacement.`,
		""
	];
	for (const term of reframe.terms) {
		const category = termCategory(term.category);
		lines.push(`- \`${term.id}\` ${proposedText(term)}${category ? ` [${category.zh} (${category.en})]` : ""}${term.origin === "new" ? " — NEW: not in bungo's term bank; an agent proposed it and the person confirmed it" : ""}`, `  their words: > ${term.quote.replace(/\s+/g, " ")}`, `  what it means here, as the person confirmed it: ${term.meaning}`, `  from: ${term.from === "feel" ? "their reaction to the previous round" : term.from === "goal" ? "their goal" : "a note of theirs attached as direction"}`);
	}
	lines.push("");
	const pictures = reframe.terms.filter((t) => t.picture);
	if (pictures.length > 0) lines.push(`${pictures.map((t) => `\`${t.id}\``).join(", ")} ${pictures.length === 1 ? "is a term" : "are terms"} about a picture. Apply ${pictures.length === 1 ? "it" : "them"} to what copy controls: cover or thumbnail text, on-screen text, its layout and line breaks, and the image the copy asks for. For anything else keep ${pictures.length === 1 ? "it" : "them"} as a note for whoever makes the picture, and do not claim the copy achieves it.`, "");
	if (step === "write") lines.push("Use each device only as far as its confirmed meaning allows, where it serves the goal and the material holds what it needs. A term is not an instruction to fill the piece with the device: the person's words say how strong the feeling is. A term is not a technique principle either, and it changes nothing about the effects of the goal.", "An independent reviewer says for every term and every variant whether the variant answers it.", "");
	if (step === "review") lines.push("In `reframe`, say for every term and for every variant whether the variant answers it: `answered`, `partly` or `not`, with a short note. Say where a variant overdoes a device beyond what the person's words and the confirmed meaning ask for, as well as where it is missing. These are notes like your others: nothing is passed or failed.", "");
	return lines;
}
/** A person's words as a quoted block, line for line, without the empty lines a file ends on. */
function quoted(words) {
	return words.replace(/\s+$/, "").split("\n").map((line) => `> ${line}`);
}
/** The entries of the person's feedback, as a prompt lists them. */
function feedbackLines(feedback) {
	const lines = [];
	for (const entry of feedback.entries) {
		lines.push(`- \`${entry.id}\` [${FIELD_TEXT[entry.field].label}] ${entry.text}`);
		if (entry.quote !== null && entry.quote !== entry.text) lines.push(...entry.quote.split("\n").map((line, i) => `  ${i === 0 ? "their words: " : ""}> ${line}`));
		if (entry.anchor) {
			if (entry.anchor.description !== "") lines.push(`  tied to this condition: ${entry.anchor.description}`);
			lines.push(entry.anchor.requires_source_quote ? "  needs a source quote: every rhetorical line has to rest on a real quote in the material" : "  needs no source quote");
		}
	}
	return lines;
}
function feedbackStatusLine(feedback) {
	return feedback.status === "confirmed" ? `The person went through these entries and kept, reworded or added each one (input \`${feedback.input}\`).` : `These entries were taken by an agent from words that were replayed from a record of what the person said elsewhere${feedback.replayed_from !== void 0 ? ` (${feedback.replayed_from})` : ""}. The person has not confirmed them (input \`${feedback.input}\`). Work from them as a reading of the person's words, and say in your notes that they are unconfirmed.`;
}
function claimLine(claim) {
	return `- \`${claim.id}\` ${claim.who !== null ? `${claim.who}: ` : ""}${claim.claim}`;
}
/** The reader card and the material check, as the steps after the brief are shown them. */
function briefSection(brief, step) {
	const reader = brief.reader;
	const lines = [
		"## The reader",
		"",
		`An agent wrote this card before the round, from the person's goal and the material (input \`${brief.input}\`). It is not the person's words. The person sees it next to the drafts and corrects it by saying so.`,
		"",
		`- Who reads it: ${reader.who}`,
		"- What they already know:",
		...reader.knows.map((line) => `  - ${line}`),
		"- What they should walk away with:",
		...reader.takeaways.map((line, i) => `  ${i + 1}. ${line}`),
		`- What the card rests on: ${reader.basis}`,
		""
	];
	if (step === "write") lines.push("Write for this reader. Do not explain what they already know, and do not assume what they do not. Every paragraph gives them something they can use: the reviewer says, paragraph by paragraph, what that is.", "How a piece explains something well for this genre is for the principle skills to say, not for this packet. Apply them paragraph by paragraph.", "");
	if (step === "review") lines.push("Read every variant as this reader.", "");
	if (step === "recheck") lines.push("Something counts as explained when this reader could follow it. The material check below is the one made before anything was fetched.", "");
	const explained = brief.claims.filter((c) => c.status === "explained");
	const gaps = brief.claims.filter((c) => c.status === "gap");
	lines.push("## What the material explains, and what it only names", "");
	if (brief.claims.length === 0) lines.push("The brief lists no stance, claim or term the piece leans on.", "");
	if (explained.length > 0) {
		lines.push(`Explained in the material (${explained.length}). The host found each passage in its own copy of the file:`);
		for (const claim of explained) lines.push(claimLine(claim), `  ${claim.material ?? ""}: "${claim.quote ?? ""}"`);
		lines.push("");
	}
	if (gaps.length > 0) {
		lines.push(`Gaps: named, and not explained (${gaps.length}):`);
		for (const claim of gaps) {
			lines.push(claimLine(claim), `  missing: ${gapReason(claim)}`);
			if (claim.looked_in.length > 0) lines.push(`  looked in: ${claim.looked_in.join(", ")}`);
		}
		lines.push("");
	}
	if (step === "write") lines.push("This list is where the brief looked; it is not a list of what you may say. The rule under \"Hard rules\" holds for everything you name.", "The person is shown the gaps. Nobody expects you to close them: a piece that leaves a gap out is right, and a piece that explains one made the explanation up.", "");
	if (step === "review") lines.push("## Reader value", "", "For every variant, go through the copy the reader will read, paragraph by paragraph. A title, a line that stands alone and a block of running text each count as one. Leave out labels and notes that are only for the person.", "In `reader_value`, name each paragraph by its first words, copied exactly, and say whether the reader on the card gains something from it: `yes`, `partly` or `no`, with a short note that names the gain or what is missing.", `In \`rejected\`, list every term, name or stance a paragraph uses that this reader could not explain to someone else after reading the piece: \`${TERM_PROBLEMS[0]}\` when the piece never says concretely what it means or how it works, \`${TERM_PROBLEMS[1]}\` when the piece does explain it and the explanation is not in the material. The gaps above are the first place to look. Copy the term exactly as the variant has it. An empty list means you found none.`, "What counts as a gain, and how an idea has to be explained to count, is for the principle skills to say, not for this packet. Judge each paragraph by them, and say in the note which of their points it meets or misses.", "The host checks that every paragraph and every term you name is in the variant as written. These are notes like your others: the person reads the drafts either way, and sees what you rejected marked as rejected.", "");
	return lines;
}
function rejectedBefore(problems) {
	if (problems === void 0 || problems.length === 0) return [];
	return [
		"## An earlier attempt was rejected",
		"",
		"The host rejected what an earlier attempt at this step handed in, for the same inputs, for these reasons (the host's own words, most recent first). Fix every one; do not hand in the same thing again:",
		"",
		...problems.map((problem) => `- ${problem}`),
		""
	];
}
/** What the fill step is sent to fetch, and how what it hands in is checked. */
function fillSection(fill) {
	const names = snapshotNames();
	const lines = [
		"## The gaps to fetch for",
		"",
		`The brief of this round found that the material names these and does not explain them (input \`${fill.input}\`). Answer every one, each once, as \`filled\` or \`unfilled\`.`,
		""
	];
	for (const gap of fill.gaps) {
		lines.push(`- \`${gap.id}\` ${gap.who !== null ? `${gap.who}: ` : ""}${gap.claim}`, `  missing: ${gap.missing}`);
		if (gap.get !== null) lines.push(`  to get: ${gap.get}`);
	}
	lines.push("", "## How to fetch, and how it is checked", "", "You have network access and a shell. Search, open pages, download, and use command-line tools as you need.", "", "- Go to the original: the page, the comment, the talk or the episode itself. A summary, a repost or a search result's snippet is not the source.", `- Save the text of every source you take a passage from, as you retrieved it, to its own file in the output dir: \`${names[0]}\`, \`${names[1]}\`, and so on. For a page that is the text a reader sees; for a recording, its captions or transcript with the times. Plain text. Not a summary, not your notes, nothing typed from memory.`, "- `quote` is the exact words of the source: copy it out of the saved file, character for character, in the source's own language. The host looks every quote up in the saved file and rejects a passage it cannot find there.", "- Take a passage long enough to explain the thing by itself: how it works, what was done, the example, the number with what it counts. A line that only names the thing again fills nothing.", "- `where`: for a recording, the time the passage starts at, like `3:31`, and who is speaking when the source says; for a page, where on it: the heading, the comment's author and date, the paragraph.", `- \`retrieved_at\` is the day you fetched the source. The host's clock says today is ${fill.today} (UTC).`, "- How many passages and sources, and how long each may be, is under \"Limits the host checks\".", "- Never invent, complete, translate or tidy a passage. What you could not retrieve is `unfilled`.", "", `Mark a gap \`unfilled\` with one of these reasons, and say in \`note\` what you tried:`, "", ...UNFILLED_REASONS.map((why) => `- \`${why}\`: ${UNFILLED_TEXT[why]}`), "", "A gap that asks what the piece or the person should decide is `editorial`: no source holds the answer, and you do not decide it.", "The host attaches the passages that hold to the story as material, with their addresses. Another role then says whether they explain each gap; you do not.", "");
	return lines;
}
/** What the re-check step is asked: the gaps that got passages, one answer each. */
function recheckSection(recheck) {
	const lines = [
		"## The gaps to check again",
		"",
		`An agent fetched passages for these gaps. They are in the material input \`${recheck.material}\`, one section per gap, and the input \`${recheck.input}\` holds the host's check of them. Answer every one, each once, and no other claim.`,
		""
	];
	for (const gap of recheck.gaps) lines.push(`- \`${gap.id}\` ${gap.who !== null ? `${gap.who}: ` : ""}${gap.claim}`, `  was missing: ${gap.missing}`, `  fetched: ${gap.passages} passage(s)`);
	lines.push("", "## How the re-check is checked", "", "The host looks every `quote` up in its own copy of the file you name. Copy it character for character: a quote it cannot find there leaves the claim a gap.", "A passage that only repeats the name of the thing does not explain it. Quote the words that say how it works, what was done or what happened.", "That a passage was fetched does not make the claim explained. Where it still is not, say so: the gap is shown to the person as a gap and the writer leaves it out.", "");
	return lines;
}
/** What the steps after the fill step are told about it. */
function fetchedSection(fetched, step) {
	const lines = ["## Fetched in this round", ""];
	lines.push(fetched.material !== null ? `An agent fetched passages from the original sources for ${fetched.filled.length} gap(s) of the brief (${fetched.filled.map((id) => `\`${id}\``).join(", ")}). They are in the material input \`${fetched.material}\`, each with its address, and the host found each one in the copy of the source the agent saved. The input \`${fetched.input}\` holds the host's check.` : `An agent was sent to the original sources for the gaps of the brief and no passage it handed in held (input \`${fetched.input}\`).`);
	if (fetched.unfilled.length > 0) lines.push(`Not filled, and still gaps: ${fetched.unfilled.map((gap) => `\`${gap.id}\` (${UNFILLED_TEXT[gap.why]})`).join(", ")}.`);
	if (step === "write") lines.push("The material check above is the one made after the fetch. A fetched passage is material like any other: what it says, the copy may say, and it stays the words of whoever said it. What is still a gap, leave out.");
	else if (step === "review") lines.push("The material check above is the one made after the fetch. A fetched passage counts as material: for what the copy may explain, and for a source quote.");
	lines.push("");
	return lines;
}
/** The parts a review is asked for in this round, which decide which of its limits apply. */
function reviewParts(draft) {
	if (draft.step !== "review") return [];
	const parts = [];
	if (draft.brief) parts.push("reader");
	const entries = draft.feedback?.entries ?? [];
	if (entries.length > 0) parts.push("feedback");
	if (anchoredEntries(entries).length > 0) parts.push("rhetoric");
	if ((draft.reframe?.terms ?? []).length > 0) parts.push("reframe");
	return parts;
}
/**
* An earlier version of the piece among the material: what each step is told
* about it. It is never a source of truth and never a template.
*/
function priorDraftSection(items, step) {
	const lines = [
		"## An earlier draft of this piece",
		"",
		...items.map((item) => `- ${PRIOR_DRAFT_KIND}: input \`${item.input}\``),
		"",
		"This is an earlier version of the piece, attached so you know what was tried before. It is not material about the subject and not a template."
	];
	if (step === "brief" || step === "recheck") lines.push("Do not cite it as the passage that explains a claim: what an earlier draft says is what someone once wrote, not evidence. The host turns a claim whose passage is in it into a gap. Do not list its sentences as claims either; list what the subject material says.");
	else if (step === "write" || step === "outline") lines.push("Do not copy its wording, its structure or its order of points, and do not take what it says as fact. Follow the goal, the person's words and the direction instead. A sentence of it may stay only where the goal and the direction call for exactly that, and then because they do.");
	else if (step === "review") lines.push("Judge the variants against the goal and the direction, not against this draft. Say in your notes where a variant copies its wording or structure instead of following the goal; a passage in it is not a source quote.");
	else if (step === "fill") lines.push("Fetch nothing for it: it is not a source.");
	lines.push("");
	return lines;
}
/**
* The version of the piece the person wants rewritten: what each step is told
* about it. The writer starts from it and keeps what was not asked to change;
* it is never evidence about the subject (D-24).
*/
function baseDraftSection(items, step, changes) {
	const lines = [
		"## The base draft of this piece",
		"",
		...items.map((item) => `- ${BASE_DRAFT_KIND}: input \`${item.input}\``),
		"",
		"The person chose this version of the piece as the base: it is to be rewritten, not replaced. The passages the person did not ask to change are ones they keep. What to change comes from the goal, the person's words and the direction they chose. It is the piece's own starting text, not material about the subject and not evidence."
	];
	if (step === "brief" || step === "recheck") lines.push("What it says about the subject is likely to stay in the piece: list those claims like any other the copy will state, and look for the passage that explains each one in the material, never in the base draft itself. Do not cite it as the passage that explains a claim: the host turns a claim whose passage is in it into a gap.");
	else if (step === "write" || step === "outline") lines.push("Start from it and revise it. Keep every passage the person did not ask to change as it is written; change what the goal, the person's words and the direction ask for, and only that. The variants are different revisions of this draft, not new pieces.", "It is not a source: that a fact is in it does not explain it. A claim the brief lists as a gap follows the rule for gaps under \"Hard rules\" even where the base draft states it; when you leave such a passage out, say so in its list with the gap.", ...step === "write" ? ["In `variants.json`, give every variant `changes_from_base`: each passage of the base draft that variant removed or substantially rewrote, copied exactly as it is written in the base draft, with `change` (`removed` or `rewritten`) and `why`: what in the goal, in the person's words, in the direction or in a gap of the brief (name its claim id) asks for it. A small edit (a word, a mark, a line break) needs no entry. An empty list says the variant kept every passage. The reviewer compares each variant with the base draft and says where a passage went without a reason."] : []);
	else if (step === "review") {
		lines.push("Every variant is a revision of this draft. Compare each one with it, passage by passage. In `base_draft`, give one note per variant: name a passage of the base draft it removed or substantially rewrote and did not list in its `changes_from_base`; a listed change whose `why` is not in the goal, in the person's words, in the direction or in a gap of the brief; and say plainly when it kept what nobody asked to change. A passage in it is not a source quote.");
		const missing = (changes ?? []).filter((c) => !c.found);
		if (changes !== void 0) lines.push("", changes.length === 0 ? "The writer listed no change to the base draft in any variant." : `The writer listed ${changes.length} change(s) to the base draft. The host looked each passage up in its own copy of the base draft${missing.length === 0 ? " and found every one." : `; ${missing.length} of them are not in it as written:`}`, ...missing.map((c) => `- ${c.variant}: "${c.passage}" (${c.change}): not in the base draft`));
	} else if (step === "fill") lines.push("Fetch nothing for it: it is not a source.");
	else lines.push("Do not take what it says as a source for any claim.");
	lines.push("");
	return lines;
}
/** Id a setup packet's goal carries when it is the project's default goal rather than one piece's. */
const SETUP_DEFAULT_GOAL = "setup-default-goal";
const STANDARD_USE_TEXT = {
	score: [
		"Score the draft against every bar. In `scores`, write one entry per bar: `pass` or `fail`, and notes that say why in terms of this draft. The review passes only when every bar passes.",
		"A bar that names where its evidence comes from is judged from real fetched data only. Cite that data in `evidence`: each item gives the source `ref` exactly as the research you are reviewing records it, and what the data shows. When that research holds no such data, fail the bar and say what is missing. Never supply, round or estimate a number yourself: evidence that is not in the research you are reviewing does not count.",
		"Give each entry of `reviewed` its own `verdict`. Fail the draft when any bar fails. Fail the research only when the research itself falls short, for example when it holds no fetched data for a data-backed bar.",
		"The bars say how good the piece has to be, not how to build it. Do not ask for a fixed structure or formula; judge each piece against the goal."
	],
	meet: ["An independent reviewer scores your draft against these bars; it is adopted only when every bar passes.", "The bars say how good the piece has to be, not how to build it. There are no fixed copy or hook types, and every piece is still decided from the goal."],
	evidence: ["For every bar that names where its evidence comes from, fetch that data and record it in `examples` or as a finding, each with the `ref` it was fetched from. The reviewer may only use data you recorded with its source.", "When the data cannot be fetched, say so plainly. Never estimate or invent a number."],
	know: ["The draft you work from was scored against these bars by an independent reviewer."],
	aim: ["This is what the person holds this project's copy to. Aim at it.", "The bars say how good the piece has to be, not how to build it. There are no fixed copy or hook types, and every piece is still decided from the goal."],
	notes: ["Say in `bars` how the drafts stand against each bar, in one short note per bar. Nothing is passed or failed here: the person reads the drafts either way.", "Never supply, round or estimate a number yourself. When a bar needs data you were not given, say that it could not be judged."]
};
/** Shape of each contract's main output file, shown in the prompt. */
const CONTRACT_HINTS = {
	research: "{\"findings\":[{\"claim\":\"...\",\"sources\":[{\"ref\":\"<url or citation>\",\"note\":\"...\"}]}],\"examples\":[{\"text\":\"...\",\"ref\":\"...\"}]}",
	draft: "{\"pieces\":[{\"id\":\"...\",\"text\":\"...\",\"serves_goal\":\"<which part of the confirmed goal this serves>\"}],\"open_questions\":[\"<writing questions you could not settle>\"]}",
	review: "{\"verdict\":\"pass|fail\",\"reviewed\":[{\"role\":\"<only to give one of the roles you review a verdict of its own>\",\"verdict\":\"pass|fail\"}],\"findings\":[{\"target\":\"...\",\"problem\":\"...\"}],\"cards\":[{\"target\":\"...\",\"rewrite\":\"...\",\"serves_goal\":\"<which confirmed goal the rewrite serves>\"}]}",
	recommendations: "{\"items\":[{\"question\":\"...\",\"serves_goal\":\"...\",\"default\":{\"text\":\"...\",\"rationale\":\"...\"},\"sources\":[{\"ref\":\"...\",\"note\":\"...\"}],\"no_data_reason\":\"<only when there are no sources>\",\"alternatives\":[{\"text\":\"...\",\"rationale\":\"...\"}]}]}",
	generic: "{\"schema\":\"<name>/v1\", \"...\": \"...\"}"
};
/**
* The whole of what a worker writes into result.json when it is done. It
* repeats nothing the host knows: the host binds the file to the attempt.
*/
const RESULT_DONE = "{\"outcome\":\"done\",\"blockers\":[]}";
function nonBlank(value) {
	return typeof value === "string" && value.trim() !== "";
}
/** The optional files of a packet, with the saved copies of a fetch named as the run they are. */
function optionalFiles(optional) {
	const snapshots = snapshotNames();
	const others = optional.filter((file) => !snapshots.includes(file));
	const named = others.map((file) => `\`${file}\``);
	if (others.length < optional.length) named.push(`\`${snapshots[0]}\` to \`${snapshots[snapshots.length - 1]}\``);
	return named.join(", ") || "none";
}
/** The bounds a draft packet carries, in one place. */
function draftBounds() {
	return {
		variants: {
			min: VARIANTS.min,
			max: VARIANTS.max
		},
		directions: {
			min: DIRECTIONS.min,
			max: DIRECTIONS.max
		}
	};
}
/** Render the first message for the agent. Paths are relative to the run dir, which is its cwd. */
function renderPrompt(packet, shape) {
	const lines = [];
	const id = packet.identity;
	const setup = packet.setup_task !== void 0;
	const draft = packet.draft;
	const feel = packet.feel;
	lines.push(`# bungo work packet ${id.attempt_id}`, "");
	lines.push(setup ? `You are the **${packet.role}** for project setup, task \`${packet.setup_task}\`. The person leads this setup and you assist: what you write is a proposal, never their words or their choice.` : draft ? `You are the **${packet.role}** for draft round ${draft.round} of story \`${packet.story}\` (step \`${draft.step}\`). A person reads what this round produces and says how it reads; nothing here is final until they accept it.` : feel ? `You are the **${packet.role}** for what a person said about draft round ${feel.round} of story \`${packet.story}\`. What you write is a proposal the person goes through, entry by entry.` : packet.reframe ? `You are the **${packet.role}** for words of the person's about story \`${packet.story}\`. What you write is a proposal the person goes through, term by term.` : `You are the **${packet.role}** for the **${packet.stage}** stage of story \`${packet.story}\`.`, "");
	lines.push("## Task", "", packet.task, "");
	if (nonBlank(packet.topic)) lines.push("## Topic", "", packet.topic, "");
	if (packet.genre) {
		const genre = packet.genre;
		lines.push("## Genre", "");
		lines.push(`\`${genre.id}\`${nonBlank(genre.kind) ? ` (kind: ${genre.kind})` : ""}${nonBlank(genre.description) ? `: ${genre.description}` : ""}`, "The genre is the project's own description of what it writes. Write and judge for this genre.", "");
	} else if (draft) lines.push("## Genre", "", "The project names no genre for this piece. Work from the goal and the topic.", "");
	if (packet.goal) {
		lines.push(setup && packet.goal.id === "setup-default-goal" ? "## The project's default goal, in the person's own words" : "## The goal, in the person's own words", "");
		lines.push(`- Who it is for: ${packet.goal.answers.audience}`);
		lines.push(`- What they should do: ${packet.goal.answers.desired_action}`);
		lines.push(`- What they take away: ${packet.goal.answers.takeaway}`);
		lines.push("");
		if (!setup) lines.push("Decide every piece from this goal. There are no fixed copy or hook types.", "If something about how to write it is unclear, do not ask the person: record it as an open question.", "");
	}
	if (feel) {
		lines.push(`## What the person said about round ${feel.round}`, "");
		lines.push(...quoted(feel.words), "");
		lines.push(feel.replayed_from !== void 0 ? `These words were replayed from a record of what the person said elsewhere (${feel.replayed_from}). They are the same words in the input \`${feel.input}\`; quote from them exactly.` : `These are the person's own words (input \`${feel.input}\`); quote from them exactly.`, `The round they read, its variants and the reviewer's notes, is among your inputs under \`${feel.previous}/\`, so you can tell what "v1" or "the second one" refers to. Take nothing from there as the person's words.`, "");
		lines.push("## The five fields", "");
		for (const field of FEEDBACK_FIELDS) lines.push(`- \`${field}\`: ${FIELD_TEXT[field].means}`);
		lines.push("", "A field may hold several entries, or none. One span of their words may feed entries in two fields.", "`rhetoric`: give the preference in `text` and what it is tied to in `anchor.description`. Set `anchor.requires_source_quote` to true only when the person ties the rhetoric to what the sources or the people in the material actually say.", "`anchor` belongs to `rhetoric` entries and to no other. Leave the key out of every other entry: do not add an empty one.", "`own_version`: `text` is their line itself, copied character for character. A version they only describe is not one; ask for it instead.", "`blind_spots`: only what they say they have not seen or do not know. Do not fill it in.", "For every field you found nothing for, give one question in `questions`. Keep it to one short line.", "");
	}
	if (packet.reframe) lines.push(...reframerSection(packet.reframe));
	if (draft?.reaction) {
		const reaction = draft.reaction;
		lines.push("## What the person said about the previous round", "");
		lines.push(...quoted(reaction.words), "");
		if (reaction.replayed_from !== void 0) lines.push(`These words were replayed from a record of what the person said elsewhere (${reaction.replayed_from}). The person has not confirmed them.`, "");
		if (draft.step === "brief") lines.push(draft.rewrite?.from_rewrite !== void 0 ? `These are the person's own words (input \`${reaction.input}\`). The script they read is among your inputs under \`${reaction.previous}/\`.` : `These are the person's own words (input \`${reaction.input}\`). The variants they read are among your inputs under \`${reaction.previous}/\`${reaction.brief !== void 0 ? `, and the reader card and material check of that round are the input \`${reaction.brief}\`` : ""}.`, "Where their words say who the reader is, what the reader already knows or what the piece should give them, change the card to match and say so in `basis`. Where they say nothing about it, keep the card as it was.", "Where they say something was not explained, that is a claim to check again. Check the material as it is now: it may have been added to since.", ...reaction.brief !== void 0 ? ["That round's material check is history: its gaps were gaps in the material that round had. Look every claim up again in the material as it is now, and do not carry a gap over only because that round had it."] : [], "Where their words take a part out of the piece, or say what the piece is no longer about, do not list the claims only that part would lean on: what nobody will write is not a gap, also when the material still holds it.", "");
		else lines.push(reaction.direction !== null ? `The direction they chose for this round: ${reaction.direction}` : "They chose no direction; their words above are the direction.", draft.rewrite?.from_rewrite !== void 0 ? `These are the person's own words (input \`${reaction.input}\`). The previous script is among your inputs under \`${reaction.previous}/\`.` : `These are the person's own words (input \`${reaction.input}\`). The previous round's variants and the reviewer's notes on them are among your inputs under \`${reaction.previous}/\`.`, packet.review_targets.length > 0 ? "This round was written in answer to those words. Say in your notes whether it answers them." : "Write this round from those words: keep what they liked and change what they did not. Their words outrank the reviewer's notes, and the material too: what their words take out of the piece stays out, also when the material still holds it.", "");
	}
	if (draft?.feedback && draft.feedback.entries.length > 0) {
		const feedback = draft.feedback;
		const anchored = anchoredEntries(feedback.entries);
		if (draft.step === "review") {
			lines.push("## The person's feedback, entry by entry", "");
			lines.push(feedbackStatusLine(feedback), "", ...feedbackLines(feedback), "");
			lines.push("In `feedback`, say for every entry and for every variant whether the variant answered it: `answered`, `partly` or `not`, with a short note. These are notes like your others: nothing is passed or failed.");
			if (anchored.length > 0) lines.push(`${anchored.map((e) => `\`${e.id}\``).join(", ")} need${anchored.length === 1 ? "s" : ""} a source quote. Go through every rhetorical line of every variant: a line that works by a figure of speech, a contrast, a claim put in someone's mouth, and not by plain statement.`, "In `rhetoric`, give each such line exactly as the variant has it, then either `traced` with the material input and the exact words in it that the line rests on, or `rejected` when the material has no such words.", "Copy every quote character for character. The host looks each one up in its own copy of the material, and a quote it cannot find there counts as made up. Do not stretch a quote to fit a line, and do not cite your own summary of the material.");
			lines.push("");
		} else if (draft.step === "write") {
			lines.push("## What the person's feedback comes down to: answer each of these", "");
			lines.push(feedbackStatusLine(feedback), "", ...feedbackLines(feedback), "");
			for (const field of FEEDBACK_FIELDS) if (feedback.entries.some((e) => e.field === field)) lines.push(`[${FIELD_TEXT[field].label}] ${FIELD_TEXT[field].next}`);
			lines.push("", "Every variant answers every entry. An independent reviewer goes through them one by one and says, for each variant, whether it did.");
			if (anchored.length > 0) lines.push("The reviewer also looks up, for every rhetorical line, the real quote in the material it rests on, and the host checks that quote against the file. A rhetorical line with no such quote is rejected and shown to the person as rejected. Write only rhetoric you can point to a quote for.");
			lines.push("");
		}
	}
	if (draft?.techniques && (draft.step === "write" || draft.step === "review")) {
		const t = draft.techniques;
		lines.push("## Technique principles the person picked", "", `The person wants this piece to have ${t.effects.length === 1 ? "this effect" : "these effects"}: ${t.effects.join(", ")}. For that, they picked these technique principles (input \`${t.input}\`). Each one is a skill in your list, on the principles axis:`, ...t.picked.map((p) => `- \`${p.skill}\`: ${p.title}`), "", "A technique is advice for that effect, and the person chose to use it. The other principle skills, the goal and the person's words still come first.", draft.step === "write" ? "Use a technique only where the material holds what it needs. A title, a hook or an opening promises only what the piece then delivers. When the material does not hold what a technique needs, leave the technique out of that variant and say so in your notes." : "For every variant, say in your notes which picked technique it uses and where. Say plainly where a technique makes a title, a hook or an opening promise more than the piece delivers, or rests on something the material does not hold.", "");
	}
	if (draft?.reframe && draft.reframe.terms.length > 0 && (draft.step === "write" || draft.step === "review")) lines.push(...reframeSection(draft.reframe, draft.step));
	if (draft?.seeds && draft.step === "write") {
		lines.push("## How the person read the material of similar pieces", "");
		for (const seed of draft.seeds.from) lines.push(`- story \`${seed.story}\`: same genre (\`${seed.because.genre}\`), and the topics share ${seed.because.terms.map((t) => `"${t}"`).join(", ")}`);
		lines.push("", `The input \`${draft.seeds.input}\` holds what the person confirmed about how they read the material of those pieces. It is about another piece: use it as a start where it fits this material, and leave it where it does not. What the person says about this piece outranks it.`, "");
	}
	if (draft?.rewrite) {
		const r = draft.rewrite;
		lines.push("## Rewrite", "", r.from_rewrite !== void 0 ? `Rewrite the previous script (input \`${r.previous_script ?? r.base.input}\`, ${r.from_rewrite}) into a full script in the style \`${r.style}\`. The style is a word, not a fixed type: write for what it asks for. Start from that script: change only what the person asked to change, and keep everything else, including the voiceover where they asked for no change.` : `Rewrite the base copy (input \`${r.base.input}\`, ${r.base.draft} variant ${r.base.variant}) into a full script in the style \`${r.style}\`. The style is a word, not a fixed type: write for what it asks for.`, r.align_to !== null ? `Align the rewrite to ${r.align_to}'s writing voice: their diction, rhythm, sentence shape and devices, as the composed voice skill describes them.` : "No person to align to is named for this rewrite: judge it by the genre, the goal, the facts and its visuals.", "", "The base is the piece's own starting text. Keep its words where nothing asks to change them.", "");
	}
	const priorDrafts = (draft?.material ?? []).filter((item) => item.kind === PRIOR_DRAFT_KIND);
	const baseDrafts = (draft?.material ?? []).filter((item) => item.kind === BASE_DRAFT_KIND);
	if (draft && draft.material.length > priorDrafts.length + baseDrafts.length) {
		lines.push("## Material", "");
		for (const item of draft.material) if (!isDraftKind(item.kind)) lines.push(`- ${item.kind}: input \`${item.input}\``);
		lines.push("", draft.step === "brief" ? "This is what the piece will be written from. Name a file in `material` and `looked_in` exactly as it is listed here." : draft.step === "fill" ? "This is what the piece is written from so far. It names the people, the titles, the dates and often the links of its sources: start from those to find each original." : draft.step === "recheck" ? "This is what the piece will be written from, with what was fetched. Name a file in `material` exactly as it is listed here." : "This is what the piece is written from. Use it directly: when it already holds a script or an outline, work from that instead of starting again from the topic.", "");
		if (draft.material.some((item) => item.kind === "fetched") && draft.step !== "fill") lines.push(`Material of the kind \`${FETCHED_KIND}\` was not attached by the person. An agent fetched its passages from the original sources for gaps a brief found, and the host found each passage in the copy of the source that agent saved. Each passage says where it is from.`, "");
	} else if (draft?.step === "brief") lines.push("## Material", "", baseDrafts.length > 0 ? "None about the subject is attached: only the base draft below, which is the piece's own text and explains nothing. Every stance or term the piece would lean on is then a gap; list the ones the base draft and the topic cannot do without, and leave `looked_in` empty." : "None is attached: the piece will be written from the topic and the goal alone. Every stance or term it would lean on is then a gap; list the ones a piece on this topic cannot do without, and leave `looked_in` empty.", "");
	if (draft && priorDrafts.length > 0) lines.push(...priorDraftSection(priorDrafts, draft.step));
	if (draft && baseDrafts.length > 0) lines.push(...baseDraftSection(baseDrafts, draft.step, draft.base_changes));
	if (draft?.step === "brief") lines.push("## What goes into the material check, and what does not", "", "In: facts, stances, claims, names and terms about the subject that the copy is likely to state, each found in the material (explained) or only named there (a gap). `who` is whose it is in the material: a person, a source, a file.", "Not in: the goal. What the person wants the reader to understand, feel, remember or do is the effect the piece aims at, and it is already the reader card. It is never a claim, never needs a source and is never a gap. The host rejects a claim whose `who` names the goal or whose text restates one of the goal's answers.", "Not in either: how to write the piece (tone, structure, length). That is for the principle and style skills, not for the material check.", "", "## How the brief is checked", "", "The host looks every `quote` up in its own copy of the file you name. Copy it character for character: a quote it cannot find there turns the claim into a gap, and the person is told that the cited passage does not exist.", "A passage that only repeats the name of a stance does not explain it. Quote the words that say how it works, what was done or what happened.", "The reader card is shown to the person as written by an agent. Do not put words in their mouth: `basis` says what is theirs (the goal) and what is your reading.", "");
	if (draft?.brief) lines.push(...briefSection(draft.brief, draft.step));
	if (draft?.fill) lines.push(...fillSection(draft.fill));
	if (draft?.recheck) lines.push(...recheckSection(draft.recheck));
	if (draft?.fetched) lines.push(...fetchedSection(draft.fetched, draft.step));
	if (packet.scope) {
		lines.push("## Scope of this check", "");
		lines.push(`The input \`${packet.scope.input}\` lays out exactly what is compared: ${packet.scope.sentences} voice sentence(s), each with an id, against ${packet.scope.skills} skill(s). Go through every voice sentence against every skill, in that order, and nothing else.`, "Name a voice sentence by its id from that input, and quote the other sentence exactly as it is written, whole.", packet.scope.known > 0 ? `${packet.scope.known} pair(s) are already on record there. When a pair you find is one of them, repeat it with the same quotes; do not report it again under different wording.` : "No pair is on record yet.", "");
	}
	if (packet.earlier) {
		lines.push("## Earlier proposals that did not pass review", "");
		lines.push(`${packet.earlier.failed} earlier proposal(s) failed their independent review. The input \`${packet.earlier.input}\` holds each one with the reviewer's findings.`, "Read them first. Do not hand in the same thing again: answer every finding, and keep what the reviewer did not object to.", "");
	}
	lines.push("## Skills to read", "");
	if (packet.skills.length === 0) lines.push("None were composed for this role.", "");
	for (const skill of packet.skills) lines.push(`- [${skill.axis}] \`${skill.id}\` (${skill.why}): read \`${skill.path}/${skill.entry}\``);
	lines.push("", packet.setup_task === "voice-check" ? "Read exactly these copies. Where the voice and another skill disagree is what you report; do not settle it." : "Read exactly these copies. If two of them disagree, stop and report it as a blocker instead of choosing one.", "");
	if (packet.skills.some((skill) => skill.axis === "persona" && skill.why === "selected")) lines.push("A skill marked [persona] is about how you talk to the person in what they read from you: your notes, questions and read-backs. It is not about the copy, which follows the style and principles skills.", "");
	if (packet.standard) {
		lines.push("## Scoring standard", "");
		lines.push(`The project's scoring standard is "${packet.standard.title}" (input \`${packet.standard.input}\`). It is the project's own; bungo has none.`, "");
		for (const bar of packet.standard.bars) lines.push(`- \`${bar.id}\` [${bar.kind}] ${bar.description} Passes when: ${bar.pass}${bar.evidence_source !== void 0 ? ` Evidence comes from: ${bar.evidence_source}` : ""}`);
		lines.push("", ...STANDARD_USE_TEXT[packet.standard.use], "");
	}
	if (packet.revision) {
		const cap = packet.revision.max_rounds;
		lines.push("## This is a rewrite", "");
		lines.push(`An independent reviewer did not pass the previous attempt. Their notes are in the input \`${packet.revision.notes}\`, and the previous attempt is among your inputs under \`previous/\`.`, "Answer every failed bar and every finding. Change what the notes call for and keep what passed.", `${packet.revision.failed_rounds} review round(s) have failed${cap !== null ? ` of the ${cap} the project allows` : ""}. When the cap is reached the work goes to a person as it is.`, "");
	}
	if (packet.hard_rules.length > 0) {
		lines.push("## Hard rules", "");
		for (const rule of packet.hard_rules) lines.push(`- (${rule.id}) ${rule.text}`);
		lines.push("");
	}
	lines.push("## Inputs", "");
	if (packet.inputs.length === 0) lines.push("None.");
	for (const input of packet.inputs) lines.push(`- ${input.name}: \`${input.path}\``);
	lines.push("");
	if (packet.review_targets.length > 0) {
		lines.push("## What you are reviewing", "");
		for (const target of packet.review_targets) lines.push(`- the work of the role \`${target.role}\``);
		lines.push("", "Its files are among your inputs. The host binds your review to exactly the files it gave you; do not copy an attempt id or a digest.", "");
	}
	if (draft) lines.push(...limitLines(draft.step, reviewParts(draft)));
	else if (feel) lines.push(...limitLines("feel"));
	else if (packet.reframe) lines.push(...limitLines("reframe"));
	if (draft) lines.push(...rejectedBefore(draft.rejected_before));
	lines.push("## Output", "");
	lines.push(`Write only inside \`${packet.output.dir}/\`. Anything written elsewhere is ignored and may fail the run.`);
	lines.push(`Required: ${packet.output.required.map((f) => `\`${f}\``).join(", ")}. Optional: ${optionalFiles(packet.output.optional)}.`);
	lines.push("No other files, no subfolders, no links.", "");
	if (draft?.step === "write") lines.push(`Hand in ${draft.variants.min} to ${draft.variants.max} variants. This is round ${draft.rounds.used} of the ${draft.rounds.max} the project allows.`, "");
	if (draft?.step === "review") lines.push(`Offer ${draft.directions.min} to ${draft.directions.max} directions. Keep every note short: the person reads them next to the drafts.`, "");
	if (draft?.step === "fill") lines.push(`Besides \`${packet.output.required[0] ?? ""}\`, the only files to hand in are the saved copies of the sources, flat in the output dir, and an optional \`notes.md\`.`, "");
	if (draft?.step === "brief") lines.push("Keep within \"Limits the host checks\" above. Write the card and the claims in the language the piece is written in.", "");
	lines.push(`Shape of \`${packet.output.required[0] ?? "the output"}\`:`, "", "```json", shape, "```", "");
	lines.push(`When you are done, write \`${packet.output.dir}/${packet.output.result}\` last, exactly:`, "", "```json", RESULT_DONE, "```", "");
	lines.push("Use outcome \"blocked\" with `blockers` filled in when you cannot finish. Do not start other agents.", "Write no run id, attempt, nonce or digest into any file: the host knows which attempt this is and binds your files to it itself.");
	lines.push("You cannot approve, adopt or publish anything: the host decides that after checking your files.", "");
	return lines.join("\n");
}
// src/core/suggest.ts
/**
* "Did you mean": the registered names closest to one that was typed and is
* not registered. Pure; it only compares strings.
*/
function distance(a, b) {
	let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		const current = [i];
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
		}
		previous = current;
	}
	return previous[b.length];
}
/**
* The ids closest to `typed`, best first, at most `max` of them. An id whose
* last segment (after the last "/") is the typed word comes first, then ids
* that contain it, then ids within a small edit distance of it, by whole id
* or by last segment. Case is ignored. Empty when nothing is close.
*/
function closestIds(typed, ids, max = 3) {
	const want = typed.trim().toLowerCase();
	if (want === "") return [];
	const last = (id) => id.slice(id.lastIndexOf("/") + 1);
	const lower = ids.map((id) => ({
		id,
		whole: id.toLowerCase(),
		tail: last(id).toLowerCase()
	}));
	const exactTail = lower.filter((c) => c.tail === want);
	if (exactTail.length > 0) return exactTail.map((c) => c.id).slice(0, max);
	const containing = lower.filter((c) => c.whole.includes(want));
	if (containing.length > 0) return containing.sort((x, y) => x.whole.length - y.whole.length || x.id.localeCompare(y.id)).map((c) => c.id).slice(0, max);
	const limit = Math.max(2, Math.floor(want.length / 3));
	return lower.map((c) => ({
		id: c.id,
		d: Math.min(distance(want, c.whole), distance(want, c.tail))
	})).filter((c) => c.d <= limit).sort((x, y) => x.d - y.d || x.id.localeCompare(y.id)).map((c) => c.id).slice(0, max);
}
// src/core/standard.ts
/**
* The scoring standard: what a draft is judged against, and how a review that
* scores against it is read.
*
* A standard belongs to the project, like routing. This module holds no
* standard of its own: no default bars, no benchmark names, no thresholds.
* The host reads the project's standard from its rules dir and passes it in;
* a review that needs one and has none does not run.
*
* A standard is a list of bars. A bar says how good the copy has to be and
* how a reviewer decides that. It never says how to build the copy: there are
* no formulas, no templates and no fixed copy or hook types here.
*
* A data-backed bar (one that names an evidence source) is judged from real
* fetched data only. The host does not take a reviewer's word for it: such a
* bar passes only with evidence that points at a source the research run
* recorded.
*/
const STANDARD_SCHEMA = "bungo-scoring-standard/v1";
const BAR_KINDS = [
	"craft",
	"performance",
	"other"
];
function isRecord(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function nonEmpty(value) {
	return typeof value === "string" && value.trim() !== "";
}
const BAR_ID = /^[a-z0-9][a-z0-9-]*$/;
function isDataBacked(bar) {
	return bar.evidence_source !== void 0;
}
function barsProblems(raw, at) {
	if (!Array.isArray(raw) || raw.length === 0) return [`${at} must be a non-empty list of bars`];
	const problems = [];
	const seen = /* @__PURE__ */ new Set();
	for (const [i, bar] of raw.entries()) {
		const where = `${at}[${i}]`;
		if (!isRecord(bar)) {
			problems.push(`${where} is not an object`);
			continue;
		}
		const id = bar["id"];
		if (typeof id !== "string" || !BAR_ID.test(id)) problems.push(`${where} needs an id of lowercase letters, digits and "-"`);
		else if (seen.has(id)) problems.push(`${where}: bar id "${id}" is used twice`);
		else seen.add(id);
		const kind = bar["kind"];
		if (typeof kind !== "string" || !BAR_KINDS.includes(kind)) problems.push(`${where}.kind must be one of ${BAR_KINDS.join(", ")}`);
		if (!nonEmpty(bar["description"])) problems.push(`${where} needs a description: what is judged, and against what`);
		if (!nonEmpty(bar["pass"])) problems.push(`${where} needs pass: when a reviewer counts the bar as passed`);
		const source = bar["evidence_source"];
		if (source !== void 0 && !nonEmpty(source)) problems.push(`${where}.evidence_source, when given, says where the real data comes from`);
		if (kind === "performance" && !nonEmpty(source)) problems.push(`${where}: a performance bar is judged from real data, so it needs evidence_source`);
	}
	return problems;
}
function abolished(raw) {
	return abolishedKeys(raw).map((w) => `${w}: fixed copy and hook types are abolished`);
}
/** Problems with a stored standard. Empty when it can be used. */
function standardProblems(raw) {
	if (!isRecord(raw)) return ["the standard is not a JSON object"];
	const problems = [];
	if (raw["schema"] !== "bungo-scoring-standard/v1") problems.push(`schema must be "${STANDARD_SCHEMA}"`);
	if (!nonEmpty(raw["title"])) problems.push("title is required");
	if (raw["reason"] !== void 0 && typeof raw["reason"] !== "string") problems.push("reason, when given, is one line of text");
	problems.push(...barsProblems(raw["bars"], "bars"), ...abolished(raw));
	return problems;
}
/** Parse the project's standard. Throws a config error on anything odd; nothing is filled in. */
function parseStandard(raw, where) {
	const problems = standardProblems(raw);
	if (problems.length > 0) throw configError("invalid_standard", `${where} is not a usable scoring standard: ${problems.join("; ")}.`, problems);
	return raw;
}
function viewBar(bar) {
	return {
		id: bar.id,
		kind: bar.kind,
		description: bar.description,
		pass: bar.pass,
		...bar.evidence_source !== void 0 ? { evidence_source: bar.evidence_source } : {}
	};
}
function standardView(standard) {
	return {
		schema: STANDARD_SCHEMA,
		title: standard.title,
		...standard.reason !== void 0 ? { reason: standard.reason } : {},
		bars: standard.bars.map(viewBar)
	};
}
/** Work scored against a standard is bound to this digest; changing a bar makes that work stale. */
function standardDigest(standard) {
	return digestJson(standardView(standard));
}
const PROPOSAL_SCHEMA = "bungo-standard-proposal/v1";
/**
* A proposal is one recommended standard and one or two alternatives, each
* with a one-line reason. It is a candidate like any other: nothing in it is
* the project's standard until a person chooses.
*/
function validateStandardProposal(raw) {
	if (!isRecord(raw)) return ["standard-proposal.json is not a JSON object"];
	const problems = [];
	problems.push(...schemaProblems(raw, PROPOSAL_SCHEMA));
	const candidates = raw["candidates"];
	if (!Array.isArray(candidates) || candidates.length < 2 || candidates.length > 3) problems.push("candidates must hold one recommended standard and one or two alternatives");
	const list = Array.isArray(candidates) ? candidates : [];
	const ids = /* @__PURE__ */ new Set();
	const shapes = /* @__PURE__ */ new Set();
	let recommended = 0;
	for (const [i, candidate] of list.entries()) {
		const at = `candidates[${i}]`;
		if (!isRecord(candidate)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		const id = candidate["id"];
		if (typeof id !== "string" || !BAR_ID.test(id)) problems.push(`${at} needs an id of lowercase letters, digits and "-"`);
		else if (ids.has(id)) problems.push(`${at}: id "${id}" is used twice`);
		else ids.add(id);
		if (candidate["recommended"] === true) recommended += 1;
		else if (candidate["recommended"] !== void 0 && candidate["recommended"] !== false) problems.push(`${at}.recommended is true or false`);
		if (!nonEmpty(candidate["title"])) problems.push(`${at} needs a title`);
		const reason = candidate["reason"];
		if (!nonEmpty(reason)) problems.push(`${at} needs a one-line reason`);
		else if (/[\r\n]/.test(reason.trim()) || reason.trim().length > 240) problems.push(`${at}.reason must be one line of at most 240 characters`);
		const bars = barsProblems(candidate["bars"], `${at}.bars`);
		problems.push(...bars);
		if (bars.length === 0) {
			const shape = digestJson(candidate["bars"].map(viewBar));
			if (shapes.has(shape)) problems.push(`${at} has the same bars as an earlier candidate`);
			shapes.add(shape);
		}
	}
	if (list.length > 0 && recommended !== 1) problems.push("exactly one candidate is marked recommended: true");
	problems.push(...abolished(raw));
	return problems;
}
/** Candidates in the order a person is shown them: the recommended one first. */
function orderCandidates(candidates) {
	return [...candidates.filter((c) => c.recommended === true), ...candidates.filter((c) => c.recommended !== true)];
}
/**
* Read a person's choice among the shown candidates: its number or its id,
* optionally followed by more words. "none" chooses nothing. Null when the
* answer is neither.
*/
function parseStandardChoice(answer, shown) {
	const word = (answer.trim().split(/\s+/)[0] ?? "").toLowerCase().replace(/[.,:;)]+$/, "");
	if (word === "none") return "none";
	if (/^\d+$/.test(word)) return shown[Number(word) - 1] ?? null;
	return shown.find((c) => c.id === word) ?? null;
}
/** Read a person's answer about one bar: Enter keeps it, "drop" leaves it out, anything else is their own pass criterion. */
function parseBarAnswer(answer) {
	const typed = answer.trim();
	if (typed === "") return { change: "keep" };
	if (typed.toLowerCase() === "drop") return { change: "dropped" };
	return {
		change: "pass_rewritten",
		pass: typed
	};
}
/** Shape of a scored review's main output file, shown in the prompt. */
const SCORED_REVIEW_HINT = "{\"verdict\":\"pass|fail\",\"reviewed\":[{\"role\":\"<only to give one of the roles you review a verdict of its own>\",\"verdict\":\"pass|fail\"}],\"scores\":[{\"bar\":\"<bar id>\",\"verdict\":\"pass|fail\",\"notes\":\"<why, in terms of this draft>\",\"evidence\":[{\"ref\":\"<a source ref exactly as the research records it>\",\"shows\":\"<what that fetched data shows>\"}]}],\"findings\":[{\"target\":\"...\",\"problem\":\"...\"}],\"cards\":[{\"target\":\"...\",\"rewrite\":\"...\",\"serves_goal\":\"<which confirmed goal the rewrite serves>\"}]}";
/**
* Shape problems of the scores in a review. Whether a bar really passes is a
* separate question, answered by `judgeScores`.
*/
function validateScores(raw, standard) {
	if (!isRecord(raw)) return [];
	const scores = raw["scores"];
	if (!Array.isArray(scores)) return ["scores must be a list with one entry per bar of the scoring standard"];
	const problems = [];
	const known = new Set(standard.bars.map((b) => b.id));
	const seen = /* @__PURE__ */ new Set();
	for (const [i, score] of scores.entries()) {
		const at = `scores[${i}]`;
		if (!isRecord(score)) {
			problems.push(`${at} is not an object`);
			continue;
		}
		const bar = score["bar"];
		if (typeof bar !== "string" || !known.has(bar)) {
			problems.push(`${at}.bar is not a bar of the scoring standard`);
			continue;
		}
		if (seen.has(bar)) problems.push(`${at}: bar "${bar}" is scored twice`);
		seen.add(bar);
		if (score["verdict"] !== "pass" && score["verdict"] !== "fail") problems.push(`${at}.verdict must be pass or fail`);
		if (!nonEmpty(score["notes"])) problems.push(`${at} needs notes that say why`);
		const evidence = score["evidence"];
		if (evidence !== void 0) {
			if (!Array.isArray(evidence)) problems.push(`${at}.evidence must be a list`);
			else if (!evidence.every((e) => isRecord(e) && nonEmpty(e["ref"]) && nonEmpty(e["shows"]))) problems.push(`${at}.evidence: each item needs ref (its source) and shows`);
		}
		if (raw["verdict"] === "pass" && score["verdict"] === "fail") problems.push(`${at}: the review says pass but bar "${bar}" failed`);
	}
	for (const bar of standard.bars) if (!seen.has(bar.id)) problems.push(`bar "${bar.id}" of the scoring standard is not scored`);
	return problems;
}
/** Source refs a research output records. Evidence may point at these and at nothing else. */
function evidenceRefs(researchDocs) {
	const refs = /* @__PURE__ */ new Set();
	const take = (item) => {
		if (isRecord(item) && nonEmpty(item["ref"])) refs.add(item["ref"].trim());
	};
	for (const doc of researchDocs) {
		if (!isRecord(doc)) continue;
		for (const finding of Array.isArray(doc["findings"]) ? doc["findings"] : []) {
			if (!isRecord(finding)) continue;
			for (const source of Array.isArray(finding["sources"]) ? finding["sources"] : []) take(source);
		}
		for (const example of Array.isArray(doc["examples"]) ? doc["examples"] : []) take(example);
	}
	return [...refs];
}
/**
* Read a validated scored review. A data-backed bar passes only when the
* reviewer passed it and cited evidence that points at a source the research
* recorded; without that it fails, whatever the reviewer wrote. The review
* passes only when the reviewer passed it and every bar passes.
*/
function judgeScores(raw, standard, allowedRefs) {
	const doc = isRecord(raw) ? raw : {};
	const scores = Array.isArray(doc["scores"]) ? doc["scores"] : [];
	const allowed = new Set(allowedRefs.map((r) => r.trim()));
	const bars = standard.bars.map((bar) => {
		const score = scores.find((s) => isRecord(s) && s["bar"] === bar.id);
		const reviewer = score?.["verdict"] === "pass" ? "pass" : "fail";
		const cited = (Array.isArray(score?.["evidence"]) ? score["evidence"] : []).filter((e) => isRecord(e) && nonEmpty(e["ref"]) && nonEmpty(e["shows"]));
		const accepted = cited.filter((e) => allowed.has(e.ref.trim())).map((e) => ({
			ref: e.ref.trim(),
			shows: e.shows
		}));
		const lacks = isDataBacked(bar) && accepted.length === 0;
		const result = {
			bar: bar.id,
			kind: bar.kind,
			verdict: reviewer === "pass" && !lacks ? "pass" : "fail",
			reviewer_verdict: reviewer,
			notes: typeof score?.["notes"] === "string" ? score["notes"] : "",
			evidence: isDataBacked(bar) ? accepted : [],
			lacks_evidence: lacks
		};
		if (!score) result.host_note = "The reviewer did not score this bar.";
		else if (lacks && reviewer === "pass") result.host_note = cited.length === 0 ? "No evidence was given. A data-backed bar cannot pass without real fetched data and its source." : "The evidence cited does not point at a source the research recorded, so it does not count. A data-backed bar cannot pass without real fetched data and its source.";
		return result;
	});
	return {
		verdict: doc["verdict"] === "pass" && bars.every((b) => b.verdict === "pass") ? "pass" : "fail",
		bars
	};
}
/**
* Who has to redo their work after a scored review.
*
* Start from what the reviewer said about each target (its own verdict in
* `reviewed`, else the review's verdict). Then the scores decide two things
* the reviewer cannot overrule: a draft fails when any bar fails, and the
* research fails when a data-backed bar has no evidence, because that data
* has to be fetched before the bar can be judged at all.
*/
function scoredTargetVerdicts(stated, judgement, targets) {
	const anyFailed = judgement.bars.some((b) => b.verdict === "fail");
	const lacksEvidence = judgement.bars.some((b) => b.lacks_evidence);
	const out = {};
	for (const target of targets) {
		let verdict = stated[target.role] ?? judgement.verdict;
		if (target.contract === "draft" && anyFailed) verdict = "fail";
		if (target.contract === "research" && lacksEvidence) verdict = "fail";
		out[target.role] = verdict;
	}
	if (judgement.verdict === "fail" && Object.values(out).every((v) => v === "pass")) for (const target of targets) out[target.role] = "fail";
	return out;
}
/** The notes a rewrite packet carries: every failed bar with the reviewer's words, plus findings and cards. */
function buildRevisionNotes(input) {
	const doc = isRecord(input.doc) ? input.doc : {};
	const bar = (id) => input.standard?.bars.find((b) => b.id === id);
	return {
		schema: "bungo-revision-notes/v1",
		review: input.review,
		reviewer_role: input.reviewerRole,
		previous_attempt: input.previousAttempt,
		failed_rounds: input.failedRounds,
		max_rounds: input.maxRounds,
		failed_bars: input.scores.filter((s) => s.verdict === "fail").map((s) => ({
			bar: s.bar,
			kind: s.kind,
			description: bar(s.bar)?.description ?? "",
			pass: bar(s.bar)?.pass ?? "",
			notes: s.notes,
			...s.host_note !== void 0 ? { host_note: s.host_note } : {}
		})),
		passed_bars: input.scores.filter((s) => s.verdict === "pass").map((s) => s.bar),
		findings: Array.isArray(doc["findings"]) ? doc["findings"] : [],
		cards: Array.isArray(doc["cards"]) ? doc["cards"] : []
	};
}
// src/hc/version.ts
/**
* Which hc bungo supports. The protocol generation did not change between
* hc releases bungo has run on, so an older core is not refused: a run on
* one records a warning that says how to update. A version bungo cannot read
* never blocks anything.
*/
/** The oldest hc release bungo is tested with and supports. */
const MIN_HC_VERSION = "0.1.23";
/** `major.minor.patch` of a version string, with an optional leading `v` and any suffix after it ignored; null when there is none. */
function parseVersion(version) {
	const match = /^v?(\d+)\.(\d+)\.(\d+)(?:$|[-+\s])/.exec(version.trim());
	if (!match) return null;
	const parts = [
		match[1],
		match[2],
		match[3]
	].map(Number);
	if (parts.some((n) => !Number.isSafeInteger(n))) return null;
	return parts;
}
/**
* Compare two versions by number, part by part: negative when `a` is older,
* 0 when equal, positive when newer. null when either cannot be read.
* A pre-release suffix is ignored, so `0.1.23-rc.1` counts as `0.1.23`.
*/
function compareVersions(a, b) {
	const left = parseVersion(a);
	const right = parseVersion(b);
	if (!left || !right) return null;
	for (let i = 0; i < 3; i += 1) {
		const diff = left[i] - right[i];
		if (diff !== 0) return Math.sign(diff);
	}
	return 0;
}
/**
* The warning for a core older than {@link MIN_HC_VERSION}, or null when the
* core is that version or newer, or its version cannot be read.
*/
function hcVersionWarning(version) {
	const order = compareVersions(version, MIN_HC_VERSION);
	if (order === null || order >= 0) return null;
	return `hc ${version} is older than ${MIN_HC_VERSION}, the oldest hc bungo supports. The run goes on, but an older core can hand an agent the environment of whatever started it, and can report a failed start for a program that is running. Run \`hc update\`, then check \`hc --version\`.`;
}
// src/host/clock.ts
/**
* Times as a person reads them: local time with the zone named, never a bare
* UTC stamp. Records on disk keep ISO UTC; only what is printed goes through
* here.
*/
function known(zone) {
	try {
		new Intl.DateTimeFormat("en-CA", { timeZone: zone });
		return true;
	} catch {
		return false;
	}
}
/**
* The zone times are shown in: the given one, else the system's. A zone the
* runtime does not know is shown as UTC, and named UTC.
*/
function zoneName(zone) {
	if (zone !== void 0 && zone !== "") return known(zone) ? zone : "UTC";
	try {
		return new Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
	} catch {
		return "UTC";
	}
}
function parts(date, zone) {
	const formatter = new Intl.DateTimeFormat("en-CA", {
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hourCycle: "h23",
		timeZone: zone
	});
	const out = {};
	for (const part of formatter.formatToParts(date)) out[part.type] = part.value;
	return out;
}
/** "18:42:07 Asia/Taipei": for progress lines. */
function clock(date, zone) {
	const name = zoneName(zone);
	const p = parts(date, name);
	return `${p["hour"]}:${p["minute"]}:${p["second"]} ${name}`;
}
/** "2026-12-01 18:42 Asia/Taipei": for a recorded time shown to a person. */
function stamp(when, zone) {
	const date = typeof when === "string" ? new Date(when) : when;
	if (Number.isNaN(date.getTime())) return String(when);
	const name = zoneName(zone);
	const p = parts(date, name);
	return `${p["year"]}-${p["month"]}-${p["day"]} ${p["hour"]}:${p["minute"]} ${name}`;
}
/** "4m 12s": how long something took. */
function elapsed(from, to) {
	const seconds = Math.max(0, Math.round((to.getTime() - from.getTime()) / 1e3));
	const minutes = Math.floor(seconds / 60);
	return minutes > 0 ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
}
// src/host/fsio.ts
/** File helpers for the host. Only the skill helpers follow file symlinks. */
function exists(file) {
	return fs.existsSync(file);
}
function readJson(file) {
	let text;
	try {
		text = fs.readFileSync(file, "utf8");
	} catch {
		throw configError("missing_file", `Cannot read ${file}.`);
	}
	try {
		return JSON.parse(text);
	} catch (error) {
		throw configError("invalid_json", `${file} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
	}
}
function readJsonIfExists(file) {
	return exists(file) ? readJson(file) : void 0;
}
/** Write through a temp file and rename, so a reader never sees half a file. */
function writeFileAtomic(file, data) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const temp = `${file}.tmp-${process.pid}-${Date.now()}`;
	fs.writeFileSync(temp, data);
	fs.renameSync(temp, file);
}
function writeJson(file, value) {
	writeFileAtomic(file, `${JSON.stringify(value, null, 2)}\n`);
}
function hashFile(file) {
	return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}
function toPosix(relative) {
	return relative.split(path.sep).join("/");
}
/**
* List everything under `root` without following links. Regular files are
* hashed; links and special files are reported as such and never opened.
*/
function scanDir(root) {
	const out = [];
	const walk = (dir) => {
		for (const name of fs.readdirSync(dir).sort()) {
			const full = path.join(dir, name);
			const rel = toPosix(path.relative(root, full));
			const stat = fs.lstatSync(full);
			if (stat.isSymbolicLink()) out.push({
				path: rel,
				type: "symlink",
				size: 0,
				nlink: stat.nlink
			});
			else if (stat.isDirectory()) {
				out.push({
					path: rel,
					type: "dir",
					size: 0,
					nlink: stat.nlink
				});
				walk(full);
			} else if (stat.isFile()) out.push({
				path: rel,
				type: "file",
				size: stat.size,
				nlink: stat.nlink,
				sha256: hashFile(full)
			});
			else out.push({
				path: rel,
				type: "other",
				size: 0,
				nlink: stat.nlink
			});
		}
	};
	if (exists(root)) walk(root);
	return out;
}
/** Regular files under `root`, hashed. Links and special files are skipped. */
function listFiles(root) {
	return scanDir(root).filter((e) => e.type === "file").map((e) => ({
		path: e.path,
		size: e.size,
		sha256: e.sha256
	}));
}
/** Resolve a skill file link only when its target is a regular file in the project. */
function skillFileTarget(full, projectRoot, skillId, rel) {
	const refuse = (why) => {
		throw configError("invalid_skill_file", `Skill "${skillId}": "${rel}" ${why}.`);
	};
	const stat = fs.lstatSync(full);
	if (stat.isFile()) return full;
	if (!stat.isSymbolicLink()) return refuse("must resolve to a regular file");
	let resolved;
	try {
		resolved = fs.realpathSync(full);
	} catch (error) {
		const code = error.code;
		return refuse(code === "ELOOP" ? "has a symlink loop" : code === "ENOENT" || code === "ENOTDIR" ? "is a dangling symlink" : "cannot resolve its symlink target");
	}
	const relative = path.relative(fs.realpathSync(projectRoot), resolved);
	if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) return refuse("is a symlink outside the project root");
	const target = fs.statSync(resolved);
	if (target.isDirectory()) return refuse("is a symlink to a directory; only regular files are allowed");
	if (!target.isFile()) return refuse("is a symlink to a special file; only regular files are allowed");
	return resolved;
}
/** Read the content at the skill's own path; never pass a symlink on to a run. */
function readSkillFile(skillDir, projectRoot, rel, skillId) {
	return fs.readFileSync(skillFileTarget(path.join(skillDir, ...rel.split("/")), projectRoot, skillId, rel));
}
/** Skill files, including in-project file links, hashed under their paths in the skill. */
function listSkillFiles(skillDir, projectRoot, skillId) {
	const out = [];
	const walk = (dir) => {
		if (fs.lstatSync(dir).isSymbolicLink()) throw configError("invalid_skill_file", `Skill "${skillId}": "." is a directory symlink.`);
		for (const name of fs.readdirSync(dir).sort()) {
			const full = path.join(dir, name);
			const rel = toPosix(path.relative(skillDir, full));
			if (fs.lstatSync(full).isDirectory()) walk(full);
			else {
				const content = readSkillFile(skillDir, projectRoot, rel, skillId);
				out.push({
					path: rel,
					size: content.length,
					sha256: createHash("sha256").update(content).digest("hex")
				});
			}
		}
	};
	if (exists(skillDir)) walk(skillDir);
	return out;
}
/** Copy the named regular files from one dir to another. */
function copyFiles(fromDir, toDir, files) {
	for (const rel of files) {
		const from = path.join(fromDir, ...rel.split("/"));
		const to = path.join(toDir, ...rel.split("/"));
		if (!fs.lstatSync(from).isFile()) throw configError("not_a_regular_file", `Refusing to copy ${rel}: not a regular file.`);
		fs.mkdirSync(path.dirname(to), { recursive: true });
		fs.copyFileSync(from, to);
	}
}
function ensureDir(dir) {
	fs.mkdirSync(dir, { recursive: true });
}
// src/host/discover.ts
/**
* What an agent would load on its own, besides what bungo hands it.
*
* Agent CLIs discover instruction files and skill folders from the cwd, its
* ancestors and the home directory. The host runs agents in an isolated run
* dir so the ancestor set is empty, and records whatever is still visible, so
* a run's record separates "selected by bungo" from "visible in the
* environment" instead of treating the first as everything.
*/
function probe(full, scope, shown) {
	let stat;
	try {
		stat = fs.statSync(full);
	} catch {
		return null;
	}
	if (stat.isFile()) return {
		scope,
		path: shown,
		kind: "file",
		sha256: hashFile(full)
	};
	if (stat.isDirectory()) {
		const files = listFiles(fs.realpathSync(full));
		return {
			scope,
			path: shown,
			kind: "dir",
			sha256: treeDigest(files),
			files: files.length
		};
	}
	return null;
}
function scanDiscoverable(runDir, home, discovery) {
	const out = [];
	let dir = path.resolve(runDir);
	let up = ".";
	for (;;) {
		for (const name of [...discovery.ancestorFiles, ...discovery.ancestorDirs]) {
			const found = probe(path.join(dir, ...name.split("/")), "ancestor", `${up}/${name}`);
			if (found) out.push(found);
		}
		const parent = path.dirname(dir);
		if (parent === dir) break;
		dir = parent;
		up = up === "." ? ".." : `${up}/..`;
	}
	for (const name of discovery.homePaths) {
		const found = probe(path.join(home, ...name.split("/")), "home", `~/${name}`);
		if (found) out.push(found);
	}
	return out;
}
// src/host/human.ts
/**
* Where a person's words come from. Either they type them at a terminal, or
* the agent they talk to passes them on word for word and says where they
* were said (a relay). Both are the person's own words. Nothing a worker
* wrote is ever read as theirs: a shell that belongs to a run can do neither.
*/
const HUMAN_SOURCE = {
	kind: "human",
	channel: "tty",
	recorded_by: "bungo-host"
};
/** Set in a worker's environment by the host. Host-only commands refuse to run when it is present. */
const RUN_ENV = "BUNGO_RUN_ID";
function ttyHuman() {
	return {
		interactive: process.stdin.isTTY === true && process.stderr.isTTY === true,
		say(line) {
			process.stderr.write(`${line}\n`);
		},
		ask(question) {
			const rl = createInterface({
				input: process.stdin,
				output: process.stderr
			});
			return new Promise((resolve) => {
				rl.question(`${question}\n> `, (answer) => {
					rl.close();
					resolve(answer);
				});
			});
		}
	};
}
/** Refuse host-only actions inside a worker's environment. */
function requireHost(env, action) {
	if (env["BUNGO_RUN_ID"] !== void 0 && env["BUNGO_RUN_ID"] !== "") throw notReady("host_only", `${action} can only be done by the host, outside a run. This shell belongs to run ${env[RUN_ENV]}.`);
}
/**
* Refuse to record a person's words unless a person is at the terminal.
* `relay` is the relayed form of the same command, which the refusal names:
* since 0.6.5 every command that records a person's words has one, so no
* step needs a terminal (docs/design/bungo-design.md D-13).
*/
function requirePerson(human, env, action, relay) {
	requireHost(env, action);
	if (!human.interactive) throw notReady("needs_person", `${action} records a person's own words. Nobody is at a terminal here, so pass on what they said, word for word, never a summary: ${relay}. Nothing was recorded.`);
}
/** The source of words a person said and the agent they talk to relayed. */
function relayedSource(saidAt, words) {
	return {
		kind: "relayed",
		channel: "relay",
		said_at: saidAt.trim(),
		words_sha256: createHash("sha256").update(words).digest("hex"),
		recorded_by: "bungo-host"
	};
}
/**
* Where the person said it, for a command that was given relayed words.
* Relayed words are the host's to record, never a worker's, and they always
* say where they were said.
*/
function requireRelay(env, action, saidAt, template) {
	requireHost(env, action);
	const from = saidAt?.trim() ?? "";
	if (from === "") throw configError("relay_needs_source", `${action} from relayed words needs where the person said them: --relayed-from "<where>", for example --relayed-from chat.${template !== void 0 ? ` The relayed form: ${template}.` : ""} Nothing was recorded.`);
	return from;
}
/** How a record's source is named where it is shown. */
function sourceText(source) {
	return source.kind === "relayed" ? `relayed from "${source.said_at}"` : "typed at a terminal";
}
// src/host/project.ts
/**
* Where things live in a project that uses bungo, and how the host reads and
* writes them. Only the host writes the ledger, the lock and the setup files.
*
*   story-rules/     active rules: layers, skill sources, skills lock, setup
*   story-ledger/    the single source of state
*   story-roadmap/   plans, outputs and per-run evidence
*   .bungo/          host config and run states (runtime)
*/
const RULES_DIR = "story-rules";
const LEDGER_DIR = "story-ledger";
const ROADMAP_DIR = "story-roadmap";
const STATE_DIR = ".bungo";
/** Find the project by walking up from `start` until a story-rules/ folder is found. */
function openProject(start) {
	let dir = path.resolve(start);
	for (;;) {
		if (exists(path.join(dir, "story-rules"))) break;
		const parent = path.dirname(dir);
		if (parent === dir) throw configError("no_project", `No ${RULES_DIR}/ folder found in ${start} or any parent. Use --project <dir>.`);
		dir = parent;
	}
	const state = path.join(dir, STATE_DIR);
	const config = readJsonIfExists(path.join(state, "config.json")) ?? {};
	checkConfig(config);
	const rules = path.join(dir, RULES_DIR);
	return {
		root: dir,
		rules,
		ledger: path.join(dir, LEDGER_DIR),
		roadmap: path.join(dir, ROADMAP_DIR),
		state,
		lockFile: path.join(rules, "skills-lock.json"),
		sourcesFile: path.join(rules, "skill-sources.json"),
		setupDir: path.join(rules, "setup"),
		config
	};
}
const LABEL_KEY = /^[a-z][a-z0-9_-]{0,31}$/;
function checkConfig(config) {
	const where = `${STATE_DIR}/config.json`;
	const labels = config.hc?.labels;
	if (labels !== void 0) {
		if (labels === null || typeof labels !== "object" || Array.isArray(labels)) throw configError("invalid_config", `${where}: hc.labels must be an object of text values.`);
		for (const [key, value] of Object.entries(labels)) {
			if (!LABEL_KEY.test(key) || typeof value !== "string" || value === "") throw configError("invalid_config", `${where}: hc.labels.${key} must be a short lowercase key with a text value.`);
			if (key.startsWith("bungo_")) throw configError("invalid_config", `${where}: hc.labels.${key}: labels starting with "bungo_" are bungo's own.`);
		}
	}
	for (const key of [
		"start_timeout_seconds",
		"wait_timeout_seconds",
		"poll_seconds"
	]) {
		const value = config.hc?.[key];
		if (value !== void 0 && (typeof value !== "number" || !(value > 0))) throw configError("invalid_config", `${where}: hc.${key} must be a number above 0.`);
	}
}
/** The hc settings of a project, with the executable defaulting to `hc` on the path. */
function hcConfig(project) {
	return project.config.hc ?? { executable: "hc" };
}
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
function checkId(kind, id) {
	if (!SAFE_ID.test(id)) throw configError("invalid_id", `${kind} id "${id}" may only use letters, digits, ".", "_" and "-".`);
	return id;
}
function storyFile(project, id) {
	return path.join(project.ledger, "stories", `${checkId("story", id)}.json`);
}
function loadStory(project, id) {
	const file = storyFile(project, id);
	if (!exists(file)) throw configError("unknown_story", `No story "${id}" in ${LEDGER_DIR}/stories/.`);
	const story = readJson(file);
	if (story.schema !== "bungo-story/v1" || story.id !== id || !Array.isArray(story.records) || typeof story.revision !== "number") throw configError("invalid_story", `${LEDGER_DIR}/stories/${id}.json is not a bungo story (schema "bungo-story/v1").`);
	return story;
}
/**
* Change a story. The write happens only if the story on disk is still at
* `expectedRevision`; the revision is then bumped by one.
*/
function updateStory(project, id, expectedRevision, change) {
	const current = loadStory(project, id);
	if (current.revision !== expectedRevision) throw conflict("revision_conflict", `Story "${id}" is at revision ${current.revision}, expected ${expectedRevision}. Re-run \`bungo next\` and try again.`);
	const next = {
		...change(current),
		id: current.id,
		revision: current.revision + 1
	};
	writeJson(storyFile(project, id), next);
	return next;
}
/** Append records to a story, under the same revision check. */
function appendRecords(project, id, expectedRevision, records) {
	return updateStory(project, id, expectedRevision, (story) => ({
		...story,
		records: [...story.records, ...records]
	}));
}
/** Where the host keeps its copies of a story's material: in the story's evidence, relative to the project root. */
function materialRel(story) {
	return `${ROADMAP_DIR}/stories/${story}/evidence/material`;
}
function loadLayer(file, expected, label) {
	const layer = parseLayer(readJson(file), label);
	if (layer.layer !== expected) throw configError("invalid_layer", `${label}: layer is "${layer.layer}", expected "${expected}" for this location.`);
	return layer;
}
/** The shared layer. Project setup reads its routing and hard rules from here only. */
function loadSharedLayer(project) {
	const where = `${RULES_DIR}/layers/shared.json`;
	const shared = path.join(project.rules, "layers", "shared.json");
	if (!exists(shared)) throw configError("missing_layer", `${where} is required.`);
	return loadLayer(shared, "shared", where);
}
/** Layers for a story, outside in: shared, then brand, series and story when they exist. */
function loadLayers(project, story) {
	const base = path.join(project.rules, "layers");
	const rel = (...parts) => [
		RULES_DIR,
		"layers",
		...parts
	].join("/");
	const layers = [loadSharedLayer(project)];
	if (story.brand !== void 0) {
		const file = path.join(base, "brand", `${checkId("brand", story.brand)}.json`);
		if (!exists(file)) throw configError("missing_layer", `Story names brand "${story.brand}" but ${rel("brand", `${story.brand}.json`)} does not exist.`);
		layers.push(loadLayer(file, "brand", rel("brand", `${story.brand}.json`)));
	}
	if (story.series !== void 0) {
		const file = path.join(base, "series", `${checkId("series", story.series)}.json`);
		if (!exists(file)) throw configError("missing_layer", `Story names series "${story.series}" but ${rel("series", `${story.series}.json`)} does not exist.`);
		layers.push(loadLayer(file, "series", rel("series", `${story.series}.json`)));
	}
	const own = path.join(base, "story", `${story.id}.json`);
	if (exists(own)) layers.push(loadLayer(own, "story", rel("story", `${story.id}.json`)));
	return layers;
}
function loadLock(project) {
	if (!exists(project.lockFile)) return null;
	return parseLock(readJson(project.lockFile), `${RULES_DIR}/skills-lock.json`);
}
function listStoryIds(project) {
	const dir = path.join(project.ledger, "stories");
	if (!exists(dir)) return [];
	return fs.readdirSync(dir).filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -5)).sort();
}
// src/host/lock-io.ts
/**
* Reading skills from disk for the lock. The lock file itself is written in
* one place only: the `bungo lock` command.
*/
const SCAN_LIMIT = 1048576;
function loadSources(project) {
	const where = `${RULES_DIR}/skill-sources.json`;
	if (!exists(project.sourcesFile)) throw configError("missing_sources", `${where} is required to lock or verify skills.`);
	const sources = readJson(project.sourcesFile);
	if (sources.schema !== "bungo-skill-sources/v1" || typeof sources.roots !== "object" || typeof sources.skills !== "object") throw configError("invalid_sources", `${where}: expected schema "bungo-skill-sources/v1" with roots and skills.`);
	for (const [name, root] of Object.entries(sources.roots)) if (![
		"in-repo",
		"git",
		"dir"
	].includes(root.kind) || typeof root.path !== "string") throw configError("invalid_sources", `${where}: root "${name}" needs kind (in-repo, git, dir) and path.`);
	for (const [id, skill] of Object.entries(sources.skills)) {
		if (!sources.roots[skill.root]) throw configError("invalid_sources", `${where}: skill "${id}" names unknown root "${skill.root}".`);
		if (!isAxis(skill.axis)) throw configError("invalid_sources", `${where}: skill "${id}" needs axis route, style or principles.`);
		const normal = path.posix.normalize(skill.path);
		if (normal.startsWith("..") || path.posix.isAbsolute(normal)) throw configError("invalid_sources", `${where}: skill "${id}" path must stay inside its root.`);
	}
	return sources;
}
function lockPolicy(sources) {
	return {
		...DEFAULT_LOCK_POLICY,
		...sources.policy
	};
}
function rootDir(project, sources, name) {
	const root = sources.roots[name];
	if (!root) throw configError("invalid_sources", `Unknown root "${name}".`);
	const dir = path.resolve(project.root, root.path);
	if (root.kind === "in-repo") {
		const rel = path.relative(project.root, dir);
		if (rel.startsWith("..") || path.isAbsolute(rel)) throw configError("invalid_sources", `Root "${name}" is in-repo but its path leaves the project.`);
	}
	return dir;
}
function git(dir, args) {
	try {
		return execFileSync("git", [
			"-C",
			dir,
			...args
		], {
			encoding: "utf8",
			stdio: [
				"ignore",
				"pipe",
				"ignore"
			]
		}).trim();
	} catch {
		throw configError("git_source", `Root at "${dir}" is declared as git but \`git ${args.join(" ")}\` failed there.`);
	}
}
function sourceOf(project, sources, rootName, skillPath, strict) {
	const root = sources.roots[rootName];
	const normal = path.posix.normalize(skillPath);
	if (root.kind === "in-repo") return {
		kind: "in-repo",
		root: rootName,
		path: normal
	};
	if (root.kind === "dir") return {
		kind: "dir",
		root: rootName,
		path: normal
	};
	const dir = rootDir(project, sources, rootName);
	const commit = git(dir, ["rev-parse", "HEAD"]);
	if (strict && git(dir, [
		"status",
		"--porcelain",
		"--",
		normal
	]) !== "") throw configError("dirty_source", `Skill folder "${normal}" in git root "${rootName}" has uncommitted changes; a commit would not describe it. Commit there first.`);
	return {
		kind: "git",
		root: rootName,
		path: normal,
		commit,
		...root.repository ? { repository: root.repository } : {}
	};
}
/**
* Read the registered skills from disk. Skills whose folder is missing are
* left out; `verifyLock` reports them as missing sources.
* `strict` is set when writing a lock: a git source must then be clean.
*/
function observeSkills(project, sources, only, strict = false) {
	const out = [];
	for (const [id, skill] of Object.entries(sources.skills)) {
		if (only && !only.includes(id)) continue;
		const dir = path.join(rootDir(project, sources, skill.root), ...skill.path.split("/"));
		if (!exists(dir) || !fs.statSync(dir).isDirectory()) continue;
		const files = listSkillFiles(dir, project.root, id).map((file) => {
			return file.path.endsWith(".md") && file.size <= SCAN_LIMIT ? {
				...file,
				text: readSkillFile(dir, project.root, file.path, id).toString("utf8")
			} : file;
		});
		out.push({
			id,
			axis: skill.axis,
			removable: skill.removable ?? true,
			source: sourceOf(project, sources, skill.root, skill.path, strict),
			entry: skill.entry ?? "SKILL.md",
			files
		});
	}
	return out;
}
/** Digest of a non-skill file a skill refers to, inside the same root. */
function externalDigest(project, sources) {
	return (root, rel) => {
		const file = path.join(rootDir(project, sources, root), ...rel.split("/"));
		try {
			return fs.lstatSync(file).isFile() ? hashFile(file) : null;
		} catch {
			return null;
		}
	};
}
// src/host/runs.ts
/**
* Run state, persisted by the host before anything is sent to hc, so a run
* can be picked up again after the calling shell or the connection is gone.
*
* Two places, on purpose:
*   <project>/.bungo/runs/<run-id>/   host-owned: state.json and the frozen candidate
*   <runs root>/<run-id>/             the agent's cwd: packet/ and attempts/<n>/candidate/
* The agent's cwd is outside the project, so the ledger, the rules and the
* host's own state are not under it.
*/
function runsDir(project) {
	return path.join(project.state, "runs");
}
function stateFile(project, runId) {
	return path.join(runsDir(project), checkId("run", runId), "state.json");
}
function frozenDir(project, runId) {
	return path.join(runsDir(project), checkId("run", runId), "frozen");
}
function isSetupRun(run) {
	return run.schema === "bungo-setup-run/v1";
}
function isDraftRun(run) {
	return run.schema === "bungo-draft-run/v1";
}
function isFeelRun(run) {
	return run.schema === "bungo-feel-run/v1";
}
function isReframeRun(run) {
	return run.schema === "bungo-reframe-run/v1";
}
function loadAnyRun(project, runId) {
	const file = stateFile(project, runId);
	if (!exists(file)) throw configError("unknown_run", `No run "${runId}" in this project.`);
	return readJson(file);
}
/** Load a run that works on a story. Setup runs are not story runs and cannot be adopted. */
function loadRun(project, runId) {
	const run = loadAnyRun(project, runId);
	if (isSetupRun(run)) throw configError("setup_run", `Run "${runId}" assists project setup (${run.task}); it belongs to no story. See \`bungo setup status\`.`);
	if (isDraftRun(run)) throw configError("draft_run", `Run "${runId}" is the ${run.step} step of draft round ${run.round} of story "${run.story}". \`bungo draft --story ${run.story}\` picks it up.`);
	if (isFeelRun(run)) throw configError("feel_run", `Run "${runId}" reads what a person said about round ${run.round} of story "${run.story}". \`bungo feel --story ${run.story}\` picks it up.`);
	if (isReframeRun(run)) throw configError("reframe_run", `Run "${runId}" proposes named terms for a person's words about story "${run.story}". \`bungo reframe --story ${run.story}\` picks it up.`);
	return run;
}
function saveRun(project, run, state, note, at) {
	const next = {
		...run,
		state,
		updated_at: at,
		history: [...run.history, {
			at,
			state,
			note
		}]
	};
	writeJson(stateFile(project, run.run_id), next);
	return next;
}
function allRuns(project) {
	const dir = runsDir(project);
	if (!exists(dir)) return [];
	const runs = [];
	for (const name of fs.readdirSync(dir)) {
		const file = path.join(dir, name, "state.json");
		if (exists(file)) runs.push(readJson(file));
	}
	return runs.sort((a, b) => a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.run_id < b.run_id ? -1 : 1);
}
/** Story runs, oldest first. */
function listRuns(project, story) {
	return allRuns(project).filter((run) => !isSetupRun(run) && !isDraftRun(run) && !isFeelRun(run) && !isReframeRun(run) && (story === void 0 || run.story === story));
}
/** Runs of the extractor, oldest first. */
function listFeelRuns(project, story) {
	return allRuns(project).filter((run) => isFeelRun(run) && (story === void 0 || run.story === story));
}
/** Runs of the reframer, oldest first. */
function listReframeRuns(project, story) {
	return allRuns(project).filter((run) => isReframeRun(run) && (story === void 0 || run.story === story));
}
/** Runs of draft rounds, oldest first. */
function listDraftRuns(project, story) {
	return allRuns(project).filter((run) => isDraftRun(run) && (story === void 0 || run.story === story));
}
/** Setup runs, oldest first. */
function listSetupRuns(project, task) {
	return allRuns(project).filter((run) => isSetupRun(run) && (task === void 0 || run.task === task));
}
function summarize(run) {
	return {
		run_id: run.run_id,
		story: run.story,
		stage: run.stage,
		role: run.role,
		round: run.round,
		attempt: run.attempt,
		state: run.state,
		inputs_sha256: run.inputs_sha256,
		...run.tree_sha256 !== void 0 ? { tree_sha256: run.tree_sha256 } : {},
		created_at: run.created_at
	};
}
/** Where isolated run dirs go: the configured root, or a per-project folder under the temp dir. */
function runsRoot(project) {
	if (project.config.runs_root !== void 0) return path.resolve(project.root, project.config.runs_root);
	const tag = createHash("sha256").update(project.root).digest("hex").slice(0, 12);
	return path.join(os.tmpdir(), "bungo-runs", tag);
}
function candidateRel(round, attempt) {
	return `attempts/r${round}-a${attempt}/candidate`;
}
// src/host/setup.ts
/**
* Project setup (one channel + one language): the person's default goal, the
* confirmed voice, the voice log, and their decisions about flagged voice
* sentences and contradictions. Files live in story-rules/setup/ and are
* written by the host only (in commands.ts). Everything a person said is
* recorded from words typed at a terminal or relayed word for word by the
* agent they talk to; an agent's setup work reaches these files only through
* the person's confirmation. This module reads.
*/
const SETUP_REL = `${RULES_DIR}/setup`;
function setupFiles(project) {
	return {
		goal: path.join(project.setupDir, "goal.json"),
		voice: path.join(project.setupDir, "voice.json"),
		waivers: path.join(project.setupDir, "axis-waivers.json"),
		lint: path.join(project.setupDir, "axis-lint.json"),
		voiceLog: path.join(project.setupDir, "voice-log.json"),
		voiceCheck: path.join(project.setupDir, "voice-check.json"),
		decisions: path.join(project.setupDir, "voice-check-decisions.json"),
		standard: path.join(project.setupDir, "standard.json"),
		principlesUpdates: path.join(project.setupDir, "principles-updates.json")
	};
}
const STANDARD_REL = `${SETUP_REL}/standard.json`;
/**
* The project's scoring standard, or null when it has none. It is read from
* the project's rules dir and from nowhere else: there is no built-in
* standard to fall back on. A file that is there but unusable is an error.
*/
function loadStandard(project) {
	const raw = readJsonIfExists(setupFiles(project).standard);
	return raw === void 0 ? null : parseStandard(raw, STANDARD_REL);
}
function loadSetup(project) {
	const files = setupFiles(project);
	const goal = readJsonIfExists(files.goal) ?? null;
	const voice = readJsonIfExists(files.voice) ?? null;
	const waiverFile = readJsonIfExists(files.waivers);
	const lint = readJsonIfExists(files.lint);
	const log = readJsonIfExists(files.voiceLog);
	const decisions = readJsonIfExists(files.decisions);
	return {
		goal,
		voice,
		waivers: waiverFile?.waivers ?? [],
		extraTerms: lint?.extra_terms ?? [],
		voiceLog: log?.entries ?? [],
		voiceCheck: readJsonIfExists(files.voiceCheck) ?? null,
		decisions: decisions?.decisions ?? [],
		started: goal !== null || voice !== null
	};
}
/** The markdown files of a skill as they are on disk, with their paths inside the skill folder. */
function skillMarkdown(project, sources, skillId) {
	const skill = sources.skills[skillId];
	if (!skill) return [];
	const dir = path.join(rootDir(project, sources, skill.root), ...skill.path.split("/"));
	if (!exists(dir)) return [];
	return listSkillFiles(dir, project.root, skillId).filter((file) => file.path.endsWith(".md")).map((file) => ({
		path: file.path,
		text: readSkillFile(dir, project.root, file.path, skillId).toString("utf8")
	}));
}
/** A skill's text for the voice check, with the digest it is locked at. */
function skillText(project, sources, entry) {
	return {
		id: entry.id,
		tree_sha256: entry.tree_sha256,
		texts: skillMarkdown(project, sources, entry.id).map((f) => f.text)
	};
}
/** Where every recorded contradiction stands now, judged against the files on disk. */
function contradictionStatus(project, sources, setup) {
	const record = setup.voiceCheck;
	if (!record) return [];
	const others = {};
	for (const id of new Set(record.flags.map((f) => f.other_skill))) others[id] = skillMarkdown(project, sources, id).map((f) => f.text);
	return flagStatuses(record, setup.decisions, {
		voice: skillMarkdown(project, sources, record.voice.skill).map((f) => f.text),
		others
	});
}
/**
* Words a person typed that the host has on record and that may say something
* about how they want the project to sound. Only these can become voice-log
* entries; an agent cannot bring words of its own.
*/
function personWords(project, setup) {
	const out = [];
	for (const id of listStoryIds(project)) for (const record of loadStory(project, id).records) {
		if (record.type === "acceptance" && fromPerson(record.source)) {
			if (record.verbatim.trim() !== "") out.push({
				ref: `story/${id}/${record.id}`,
				kind: "acceptance",
				text: record.verbatim,
				source: record.source
			});
			continue;
		}
		if (record.type !== "approval" || !fromPerson(record.source)) continue;
		const approval = record;
		out.push({
			ref: `story/${id}/${approval.id}`,
			kind: "approval",
			text: approval.verbatim,
			source: approval.source
		});
	}
	for (const waiver of setup.waivers) {
		if (!fromPerson(waiver.source)) continue;
		out.push({
			ref: `setup/keep/${waiver.sentence_sha256.slice(0, 12)}`,
			kind: "sentence-stays",
			text: waiver.verbatim,
			source: waiver.source
		});
	}
	for (const decision of decisionStates(setup.decisions)) {
		if (decision.state !== "current") continue;
		out.push({
			ref: decision.supersedes === void 0 ? `setup/decide/${decision.flag_id.slice(0, 12)}` : `setup/decide/${decision.flag_id.slice(0, 12)}/${decision.id.slice(0, 12)}`,
			kind: "contradiction-decision",
			text: decision.verbatim,
			source: decision.source
		});
	}
	return out;
}
/** Run the axis lint over the markdown files of a voice skill as they are on disk. */
function voiceFlags(project, sources, skillId, setup) {
	return lintVoice(skillId, skillMarkdown(project, sources, skillId), setup.waivers, setup.extraTerms);
}
const WRITING_STAGES = [
	"copy",
	"script",
	"social"
];
/**
* Does project setup allow composing this role now?
* `selected` are the composed skill ids for the role.
*/
function checkSetup(project, setup, lock, sources, stage, selected) {
	const warnings = [];
	const blockers = [];
	if (!WRITING_STAGES.includes(stage)) return {
		warnings,
		blockers
	};
	if (!setup.started) {
		warnings.push(`Project setup has not been run (${SETUP_REL}/ has no goal or voice). This is allowed for now; run \`bungo setup goal\` and \`bungo setup voice\` to confirm them.`);
		return {
			warnings,
			blockers
		};
	}
	if (stage === "copy" && !setup.goal) blockers.push({
		code: "setup_goal_missing",
		message: "Project setup has a voice but no confirmed default goal. Run `bungo setup goal`."
	});
	if (!setup.voice) {
		if (stage === "copy") blockers.push({
			code: "setup_voice_missing",
			message: "Project setup has a goal but no confirmed voice. Run `bungo setup voice --skill <id>`."
		});
		return {
			warnings,
			blockers
		};
	}
	const voice = setup.voice;
	if (!selected.includes(voice.skill)) {
		if (stage === "copy") blockers.push({
			code: "voice_not_composed",
			message: `The confirmed voice "${voice.skill}" is not among this role's composed skills. Add it on the style axis in a rules layer.`
		});
		return {
			warnings,
			blockers
		};
	}
	const entry = lock?.skills[voice.skill];
	if (!entry) {
		blockers.push({
			code: "voice_not_locked",
			message: `The voice "${voice.skill}" has no lock entry. Run \`bungo lock\`.`
		});
		return {
			warnings,
			blockers
		};
	}
	if (entry.axis !== "style") blockers.push({
		code: "voice_wrong_axis",
		message: `The voice "${voice.skill}" is locked on the "${entry.axis}" axis; a voice belongs on "style".`
	});
	if (entry.tree_sha256 !== voice.confirmed_tree_sha256) blockers.push({
		code: "voice_changed",
		message: `The voice "${voice.skill}" changed since it was confirmed. Work built on the old voice is stale. Run \`bungo setup voice --skill ${voice.skill}\` to confirm the new text, then decide whether to rerun.`
	});
	if (sources) {
		const skill = sources.skills[voice.skill];
		if (skill) {
			const entryFile = path.join(rootDir(project, sources, skill.root), ...skill.path.split("/"), ...(skill.entry ?? "SKILL.md").split("/"));
			const declared = exists(entryFile) ? frontmatterAxis(fs.readFileSync(entryFile, "utf8")) : null;
			if (declared !== null && declared !== "style") blockers.push({
				code: "voice_wrong_axis",
				message: `The voice file declares axis "${declared}" in its frontmatter; a voice is "style".`
			});
		}
		const open = unresolved(voiceFlags(project, sources, voice.skill, setup));
		if (open.length > 0) blockers.push({
			code: "axis_lint_unresolved",
			message: `${open.length} sentence(s) in the voice read like rules. Move each to principles or route, or record that it stays with \`bungo setup keep --sentence <sha256 prefix>\`.`,
			flags: open
		});
		const contradictions = setup.voiceCheck?.voice.skill === voice.skill ? openContradictions(contradictionStatus(project, sources, setup)) : [];
		if (contradictions.length > 0) blockers.push({
			code: "voice_contradictions_unresolved",
			message: `${contradictions.length} contradiction(s) between the voice and other skills are undecided. Decide each with \`bungo setup decide --flag <id prefix>\`, or change the wording of either sentence.`,
			contradictions
		});
		else if (lock) {
			const state = voiceCheckState(setup.voiceCheck, lockedInfo(lock), voice.skill);
			const how = "Run `bungo setup assist voice-check`, then `bungo collect --run <id>` when it is done, and decide any contradiction it reports with `bungo setup decide --flag <id prefix>`.";
			if (state === "never_run") blockers.push({
				code: "voice_check_missing",
				message: `The voice "${voice.skill}" has never been compared with the principles and route skills. ${how}`
			});
			else if (state === "stale") blockers.push({
				code: "voice_check_stale",
				message: `The voice check is out of date: the voice "${voice.skill}", or a principles or route skill it was compared with, changed since it was run. ${how}`
			});
		}
	}
	return {
		warnings,
		blockers
	};
}
// src/host/ux.ts
/**
* One way of asking, one way of confirming and one way of summing up, for
* every command that records what a person says at a terminal.
*
*   heading   what the command is about to ask, and that words are kept as typed
*   ask       a question; the answer is the person's own words
*   choose    a question with a few listed answers
*   keepEditDelete  one proposed item of a list: keep it, reword it or drop it
*   confirm   what is about to be recorded, then `y` to record or `n` to cancel
*   recorded  what was recorded, and what comes next
*/
/** The keys every confirmation takes. Anything but yes cancels. */
const CONFIRM_HINT = "[y] record  ·  [n] cancel";
function heading(human, title, lines = []) {
	human.say(`── ${title} ──`);
	for (const line of lines) human.say(line);
}
/** True for the answers that mean yes: `y` or `yes`, in any case. */
function isYes(answer) {
	const typed = answer.trim().toLowerCase();
	return typed === "y" || typed === "yes";
}
/**
* Show what is about to be recorded and ask once. Records only on `y` or
* `yes`; anything else cancels and nothing is written.
*/
async function confirm(human, summary, code = "not_recorded") {
	human.say("About to record:");
	for (const line of summary) human.say(`  ${line}`);
	const answer = await human.ask(`Record this? ${CONFIRM_HINT}`);
	if (!isYes(answer)) throw notReady(code, "Cancelled. Nothing was recorded.");
	return answer;
}
/** A yes-or-no question about one item of a list. Not a record by itself. */
async function yesNo(human, question) {
	return isYes(await human.ask(`${question} [y] yes  ·  [n] no`));
}
/** The keys every proposed item takes. */
const ITEM_HINT = "[y] keep  ·  [e] edit  ·  [d] delete";
/**
* Show one item an agent proposed and ask what the person does with it. An
* agent's proposal is nothing until the person keeps it, so an answer that is
* none of the three is asked for once more, and after that the item is
* dropped: never kept by default.
*/
async function keepEditDelete(human, lines) {
	for (const line of lines) human.say(line);
	for (const question of [`Keep it? ${ITEM_HINT}`, `Type y, e or d. ${ITEM_HINT}`]) {
		const choice = parseEntryAnswer(await human.ask(question));
		if (choice !== null) return choice;
	}
	human.say("  No clear answer, so it is not kept.");
	return "delete";
}
/** The closing lines every recording command prints. */
function recorded(what, next) {
	return [...what.map((line) => `Recorded: ${line}`), ...next.map((line) => `Next: ${line}`)];
}
/** Shorten text for a one-line summary. */
function brief(text, max = 100) {
	const flat = text.replace(/\s+/g, " ").trim();
	return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}
// src/host/watch.ts
/**
* Watching a terminal the host just started: did the agent really begin, and
* when is it done.
*
* A started terminal is not a working agent. An agent CLI can sit at a
* dialog forever, and the host would wait forever with it. So after a launch
* the host looks at the terminal until it sees the agent at work, and gives
* up with what is on screen when it does not.
*/
/** Used when `.bungo/config.json` sets no `hc.start_timeout_seconds`, `wait_timeout_seconds` or `poll_seconds`. */
const WATCH_DEFAULTS = {
	startTimeoutMs: 18e4,
	waitTimeoutMs: 18e5,
	pollMs: 4e3
};
/** How often the host answers the same folder-trust dialog before it gives up. */
const MAX_TRUST_CONFIRMS = 3;
/** How often the host moves the cursor of a folder-trust dialog before it gives up. */
const MAX_TRUST_MOVES = 4;
/** How long the host waits after a key before it looks at a dialog again. */
const DIALOG_SETTLE_MS = 500;
/** How long an agent that says it stopped is given to write its result before the run is given up on. */
const STOPPED_GRACE_MS = 6e4;
/** How often a long wait says that it is still waiting. */
const HEARTBEAT_MS = 6e4;
/** A result file that is there this long counts as final, whatever the agent still says about itself. */
const RESULT_GRACE_MS = 2e4;
function hasOutput(candidateDir) {
	try {
		return fs.readdirSync(candidateDir).length > 0;
	} catch {
		return false;
	}
}
function flat(screen) {
	return screen.replace(/\s+/g, " ").trim();
}
/** The known trust dialog text on this screen, if any. */
function trustPromptOn(screen) {
	const lower = flat(screen).toLowerCase();
	return TRUST_PROMPT_TEXTS.find((t) => lower.includes(t)) ?? null;
}
/**
* A call to hc that is safe to repeat (`terminal.get`, `terminal.read`,
* `terminal.list`, and `terminal.kill` of a terminal the host started),
* tried again when hc answers `unavailable`: the core cannot serve the call
* for now (hc 0.1.23 lists the kind for terminal.kill). After
* {@link UNAVAILABLE_RETRIES} more tries the error stands. Any other error
* is not retried. `terminal.run` is never repeated: a start hc refused is
* looked up by label instead.
*/
async function retryUnavailable(call, pacing, pollMs) {
	for (let tries = 0;; tries += 1) try {
		return await call();
	} catch (error) {
		if (!(error instanceof HcRpcError && error.kind === "unavailable") || tries >= 3) throw error;
		await pacing.sleep(pollMs);
	}
}
async function look(hc, address, pacing, pollMs) {
	try {
		return await retryUnavailable(() => hc.get(address), pacing, pollMs);
	} catch (error) {
		if (error instanceof HcRpcError && error.kind === "not_found") return null;
		throw error;
	}
}
async function screenOf(hc, address, pacing, pollMs) {
	try {
		return (await retryUnavailable(() => hc.read(address, 0), pacing, pollMs)).text;
	} catch (error) {
		if (error instanceof HcRpcError) return "";
		throw error;
	}
}
/**
* Look at a freshly started terminal until the agent shows it is at work:
* it reports itself working, its screen keeps changing, or it has written
* into its candidate dir. A folder-trust dialog the adapter declares is
* confirmed on the way, and only in this terminal, which the host started in
* a run dir it made: its cursor is moved onto the trust option, and that
* option is chosen only once the cursor is seen on it. A known trust or
* permission dialog the host has no safe answer for, or one that stays open,
* ends the check at once with `prompt` set. When nothing happens in time the
* caller gets the screen.
*/
async function confirmStarted(hc, target, adapter, pacing, options) {
	const deadline = pacing.now().getTime() + options.timeoutMs;
	let previous = null;
	let changes = 0;
	let confirms = 0;
	let moves = 0;
	let screen = "";
	const stop = (reason, prompt) => ({
		started: false,
		by: null,
		trustConfirmed: confirms > 0,
		screen,
		reason,
		...prompt !== void 0 ? { prompt } : {}
	});
	const go = (by) => ({
		started: true,
		by,
		trustConfirmed: confirms > 0,
		screen
	});
	for (;;) {
		if (hasOutput(target.candidateDir)) return go("output");
		const terminal = await look(hc, target.address, pacing, options.pollMs);
		if (!terminal) return stop("hc no longer has the terminal");
		screen = await screenOf(hc, target.address, pacing, options.pollMs);
		if (terminal.state !== "live") return stop(`the program ended before it produced anything (${terminal.state}${terminal.exit_code !== null ? `, exit ${terminal.exit_code}` : ""})`);
		const lower = flat(screen).toLowerCase();
		const prompt = trustPromptOn(screen);
		const dialog = adapter.trustDialog;
		if (dialog && lower.includes(dialog.text.toLowerCase())) {
			if (terminal.labels["bungo_run"] !== target.runId) return stop("a folder-trust dialog is open in a terminal that is not this run's", prompt ?? dialog.text);
			const option = dialog.option.toLowerCase();
			if (lower.includes(`${dialog.cursor} ${option}`.toLowerCase())) {
				if (confirms >= MAX_TRUST_CONFIRMS) return stop("the agent's folder-trust dialog stayed open after it was confirmed", prompt ?? dialog.text);
				await hc.keys(target.address, dialog.keys);
				confirms += 1;
			} else if (lower.includes(option)) {
				if (moves >= MAX_TRUST_MOVES) return stop(`the cursor of the agent's folder-trust dialog did not reach "${dialog.option}"`, prompt ?? dialog.text);
				await hc.keys(target.address, dialog.move);
				moves += 1;
				await pacing.sleep(DIALOG_SETTLE_MS);
				continue;
			} else return stop(`the agent's folder-trust dialog does not show the option "${dialog.option}", so the host does not answer it`, prompt ?? dialog.text);
			previous = null;
			changes = 0;
		} else if (prompt !== null) return stop("the agent opened a folder-trust or permission dialog that bungo has no safe answer for", prompt);
		else {
			if (terminal.status === "working") return go("status");
			const now = flat(screen);
			if (previous !== null && now !== "" && now !== previous) changes += 1;
			if (changes >= 2) return go("screen");
			if (now !== "") previous = now;
		}
		if (pacing.now().getTime() >= deadline) return stop(`nothing happened within ${Math.round(options.timeoutMs / 1e3)} seconds`);
		await pacing.sleep(options.pollMs);
	}
}
/**
* Wait until the attempt's result file is there and the agent is done with
* its turn, the program ends without one, or the time is up. The result file
* is the signal; a terminal saying "done" is never enough on its own.
*/
async function waitForResult(hc, target, pacing, options) {
	const began = pacing.now().getTime();
	const deadline = began + options.timeoutMs;
	let resultSince = null;
	let stoppedSince = null;
	let told = began;
	for (;;) {
		const present = fs.existsSync(path.join(target.candidateDir, RESULT_FILE));
		const terminal = await look(hc, target.address, pacing, options.pollMs);
		const now = pacing.now().getTime();
		if (present && resultSince === null) resultSince = now;
		const verdict = judgeCompletion(present, terminal ? {
			state: terminal.state,
			status: terminal.status
		} : null);
		if (verdict === "collect") return {
			outcome: "collect",
			terminal
		};
		if (present && resultSince !== null && now - resultSince >= RESULT_GRACE_MS) return {
			outcome: "collect",
			terminal
		};
		if (verdict === "ended_without_result" || !present && terminal === null) return {
			outcome: "ended_without_result",
			terminal
		};
		stoppedSince = !present && terminal !== null && terminal.status !== null && terminal.status !== "working" ? stoppedSince ?? now : null;
		if (stoppedSince !== null && now - stoppedSince >= STOPPED_GRACE_MS) return {
			outcome: "stopped_without_result",
			terminal
		};
		if (now >= deadline) return {
			outcome: "timeout",
			terminal
		};
		if (now - told >= HEARTBEAT_MS) {
			told = now;
			options.onWaiting?.(now - began);
		}
		await pacing.sleep(options.pollMs);
	}
}
/** The last lines of a screen, without the blank ones, for an error a person reads. */
function screenTail(screen, lines = 16) {
	return screen.split(/\r?\n/).map((line) => line.trimEnd()).filter((line) => line.trim() !== "").slice(-lines);
}
// src/core/technique.ts
/** An effect name: lowercase letters, digits and hyphens, starting with a letter. */
const EFFECT_NAME = /^[a-z][a-z0-9-]*$/;
const REQUIRED_KEYS = [
	"title",
	"effects",
	"fits",
	"not_for",
	"evidence",
	"source"
];
const OPTIONAL_KEYS = ["requires", "clashes"];
const KEYS = [...REQUIRED_KEYS, ...OPTIONAL_KEYS];
function unquote(value) {
	const v = value.trim();
	if (v.length >= 2 && (v.startsWith("\"") && v.endsWith("\"") || v.startsWith("'") && v.endsWith("'"))) return v.slice(1, -1);
	return v;
}
/**
* Read the `technique:` block of a skill's entry file. The block sits in the
* front matter, at the start of a line, and holds one `key: value` per
* indented line; values are single lines. `effects` is comma-separated,
* `clashes` is separated by `|`.
*
* Returns `meta: null` and no problems for a file that has no such block: it
* is not a technique. A block that is there and incomplete is a problem, with
* every reason listed.
*/
function parseTechnique(text) {
	const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
	if (!front || front[1] === void 0) return {
		meta: null,
		problems: []
	};
	const lines = front[1].split(/\r?\n/);
	const start = lines.findIndex((line) => /^technique:\s*$/.test(line));
	if (start === -1) return {
		meta: null,
		problems: []
	};
	const raw = /* @__PURE__ */ new Map();
	const problems = [];
	for (const line of lines.slice(start + 1)) {
		if (line.trim() === "") continue;
		if (!/^\s/.test(line)) break;
		const match = /^\s+([a-z_]+):(.*)$/.exec(line);
		if (!match) {
			problems.push(`technique: a line is not "key: value": "${line.trim()}"`);
			continue;
		}
		const key = match[1];
		if (!KEYS.includes(key)) {
			problems.push(`technique: unknown key "${key}". Keys: ${KEYS.join(", ")}.`);
			continue;
		}
		if (raw.has(key)) problems.push(`technique: "${key}" is given twice`);
		raw.set(key, unquote(match[2]));
	}
	for (const key of REQUIRED_KEYS) if ((raw.get(key) ?? "").trim() === "") problems.push(`technique: "${key}" is missing or empty`);
	const effects = (raw.get("effects") ?? "").split(",").map((e) => e.trim()).filter((e) => e !== "");
	for (const effect of effects) if (!EFFECT_NAME.test(effect)) problems.push(`technique: effect "${effect}" is not a name (lowercase letters, digits and hyphens)`);
	if (new Set(effects).size !== effects.length) problems.push("technique: an effect is named twice");
	if (problems.length > 0) return {
		meta: null,
		problems
	};
	const requires = (raw.get("requires") ?? "").trim();
	return {
		meta: {
			title: raw.get("title").trim(),
			effects,
			fits: raw.get("fits").trim(),
			not_for: raw.get("not_for").trim(),
			...requires !== "" ? { requires } : {},
			evidence: raw.get("evidence").trim(),
			source: raw.get("source").trim(),
			clashes: (raw.get("clashes") ?? "").split("|").map((c) => c.trim()).filter((c) => c !== "")
		},
		problems: []
	};
}
/** The effects the offered techniques name, each with its techniques, in the order they first appear. */
function effectsOf(catalog) {
	const out = /* @__PURE__ */ new Map();
	for (const t of catalog) {
		if (t.meta === null) continue;
		for (const effect of t.meta.effects) out.set(effect, [...out.get(effect) ?? [], t.skill]);
	}
	return [...out.entries()].map(([name, techniques]) => ({
		name,
		techniques
	}));
}
/**
* The effects a person named, matched to the catalog's effect names exactly
* once whitespace is trimmed. Unknown names are returned apart; nothing is
* guessed.
*/
function matchEffects(catalog, named) {
	const names = new Set(effectsOf(catalog).map((e) => e.name));
	const known = [];
	const unknown = [];
	for (const raw of named) {
		const name = raw.trim();
		if (names.has(name)) {
			if (!known.includes(name)) known.push(name);
		} else unknown.push(raw);
	}
	return {
		known,
		unknown
	};
}
/** The latest technique choice of a story that a person made, or null. */
function latestTechniqueChoice(records) {
	let found = null;
	for (const record of records) if (record.type === "technique-choice" && fromPerson(record.source)) found = record;
	return found;
}
function emptyHistory() {
	return {
		kept: [],
		accepted: [],
		dropped: [],
		set_aside: [],
		said: []
	};
}
/**
* What the person decided about each technique, across the given stories,
* read from the ledger in order. Only what a person said counts: choices
* and reactions from a person (typed or relayed), and acceptances. A replay
* nobody confirmed is not the person's.
*/
function techniqueHistories(stories) {
	const out = /* @__PURE__ */ new Map();
	const of = (skill) => {
		let h = out.get(skill);
		if (!h) {
			h = emptyHistory();
			out.set(skill, h);
		}
		return h;
	};
	for (const story of stories) {
		const used = /* @__PURE__ */ new Set();
		const roundSkills = /* @__PURE__ */ new Map();
		for (const record of story.records) {
			if (record.type === "draft") {
				const skills = record.techniques?.skills ?? [];
				roundSkills.set(record.id, {
					round: record.round,
					skills
				});
				for (const skill of skills) used.add(skill);
				continue;
			}
			if (record.type === "technique-choice") {
				if (!fromPerson(record.source)) continue;
				const item = () => ({
					story: story.id,
					record: record.id,
					at: record.recorded_at,
					words: record.words
				});
				for (const p of record.picked) if (used.has(p.skill)) of(p.skill).kept.push(item());
				for (const s of record.set_aside) (used.has(s.skill) ? of(s.skill).dropped : of(s.skill).set_aside).push(item());
				continue;
			}
			if (record.type === "acceptance") {
				const a = record;
				const round = roundSkills.get(a.draft);
				if (!round || !fromPerson(a.source)) continue;
				for (const skill of round.skills) of(skill).accepted.push({
					story: story.id,
					record: a.id,
					round: a.round,
					at: a.recorded_at,
					words: a.verbatim
				});
				continue;
			}
			if (record.type === "reaction") {
				const r = record;
				const round = roundSkills.get(r.draft);
				if (!round || !fromPerson(r.source)) continue;
				for (const skill of round.skills) of(skill).said.push({
					story: story.id,
					record: r.id,
					round: r.round,
					at: r.recorded_at,
					words: r.words
				});
			}
		}
	}
	return out;
}
/** The person's decisions for and against a technique, counted the same way every time. */
function historyScore(history) {
	return history.kept.length + history.accepted.length - history.dropped.length - history.set_aside.length;
}
/** Where a phrase is in a text, ignoring case; the person's own characters there. */
function findPhrase(text, phrase) {
	const wanted = normalizeItemText(phrase).toLowerCase();
	if (wanted === "") return null;
	const hay = text.toLowerCase();
	const at = hay.indexOf(wanted);
	if (at === -1) return null;
	return hay.length === text.length ? text.slice(at, at + wanted.length) : phrase;
}
function plural(n, one, many = `${one}s`) {
	return `${n} ${n === 1 ? one : many}`;
}
function whyHere(history, score, anyHistory) {
	const parts = [];
	if (history.kept.length > 0) parts.push(`you picked it again ${plural(history.kept.length, "time")} after a round used it`);
	if (history.accepted.length > 0) parts.push(`you accepted ${plural(history.accepted.length, "round")} that used it`);
	if (history.dropped.length > 0) parts.push(`you set it aside ${plural(history.dropped.length, "time")} after a round used it`);
	if (history.set_aside.length > 0) parts.push(`you set it aside ${plural(history.set_aside.length, "time")} before using it`);
	if (parts.length === 0) return anyHistory ? "You have not decided about this one yet, so it keeps its place in the rules layers' order among the ones you have not decided about." : "No earlier decision of yours exists yet, so it is in the order the rules layers list it.";
	return `${parts.join("; ")} (count ${score >= 0 ? "+" : ""}${score}).`.replace(/^./, (c) => c.toUpperCase());
}
/**
* Suggest technique principles for the effects a person asked for. Pure and
* deterministic: the same catalog, words and ledger give the same answer.
*
* A technique that helps none of the effects is left out. One that cannot be
* read or is not locked, or that requires something from the material while
* the story has no material at all, is withheld with the reason. The rest are
* offered, each with every conflict found in the person's own words, ordered
* by the person's earlier decisions (kept and accepted count for, dropped and
* set aside against), ties in the layers' order.
*/
function suggestTechniques(input) {
	const histories = techniqueHistories(input.history);
	const wanted = [...new Set(input.effects.map((e) => e.trim()))];
	const offered = [];
	const withheld = [];
	for (const t of input.catalog) {
		const serves = t.meta ? t.meta.effects.filter((e) => wanted.includes(e)) : [];
		if (t.meta !== null && serves.length === 0) continue;
		if (t.meta === null || t.problem !== void 0 || t.tree_sha256 === null) {
			withheld.push({
				skill: t.skill,
				title: t.meta?.title ?? null,
				serves,
				code: "unavailable",
				why: t.problem ?? "it is not in the skills lock; run `bungo lock`"
			});
			continue;
		}
		const meta = t.meta;
		if (meta.requires !== void 0 && !input.hasMaterial) {
			withheld.push({
				skill: t.skill,
				title: meta.title,
				serves,
				code: "no_material",
				why: `It needs this from the material: ${meta.requires} This story has no material yet, so nothing can show it, and a title or an opening built on it would promise what the piece cannot deliver. Attach the material, and it is offered again.`
			});
			continue;
		}
		const history = histories.get(t.skill) ?? emptyHistory();
		const conflicts = [];
		for (const phrase of meta.clashes) for (const said of input.words) {
			const quote = findPhrase(said.text, phrase);
			if (quote !== null) conflicts.push({
				kind: "stated",
				where: said.where,
				quote,
				phrase
			});
		}
		const lastAside = [...history.dropped, ...history.set_aside].sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
		const latest = lastAside[lastAside.length - 1];
		if (latest) conflicts.push({
			kind: "set-aside",
			where: `your choice in story ${latest.story} (${latest.at.slice(0, 10)})`,
			quote: latest.words
		});
		offered.push({
			skill: t.skill,
			title: meta.title,
			serves,
			effects: meta.effects,
			fits: meta.fits,
			not_for: meta.not_for,
			...meta.requires !== void 0 ? { requires: meta.requires } : {},
			evidence: meta.evidence,
			source: meta.source,
			tree_sha256: t.tree_sha256,
			score: historyScore(history),
			history,
			conflicts
		});
	}
	const anyHistory = offered.some((s) => s.history.kept.length + s.history.accepted.length + s.history.dropped.length + s.history.set_aside.length > 0);
	return {
		effects: wanted,
		offered: offered.map((s, i) => ({
			s,
			i
		})).sort((a, b) => b.s.score - a.s.score || a.i - b.i).map(({ s }, i) => ({
			...s,
			rank: i + 1,
			why_here: whyHere(s.history, s.score, anyHistory)
		})),
		withheld,
		ordered_by: anyHistory ? "history" : "layers"
	};
}
function clip(text, max = 160) {
	const one = text.replace(/\s+/g, " ").trim();
	return one.length <= max ? one : `${one.slice(0, max - 1)}…`;
}
/**
* The suggestion as a person reads it: the recommendation first, then each
* technique with why it fits, when it does not and what it rests on, then
* the conflicts, then what was withheld and why. It says that nothing is
* applied until the person picks.
*/
function suggestionLines(result) {
	const effects = result.effects.join(", ");
	const lines = [];
	const n = result.offered.length;
	if (n === 0) lines.push(`No technique principle is offered for the effect${result.effects.length === 1 ? "" : "s"} ${effects}.${result.withheld.length > 0 ? " The ones that would fit are withheld; the reasons are below." : ""}`);
	else {
		lines.push(`For the effect${result.effects.length === 1 ? "" : "s"} ${effects}, ${plural(n, "technique principle")} ${n === 1 ? "fits" : "fit"}: ${result.offered.map((s) => s.title).join("; ")}.`, result.ordered_by === "history" ? "They are ordered by what you decided about them before: picked again or accepted counts for one, set aside counts against it. Ties keep the order the rules layers list them in." : "No earlier decision of yours about them exists yet, so they are in the order the rules layers list them. Later suggestions are ordered by what you pick and set aside.", "These are suggestions only. Nothing is applied until you pick; a pick changes the writer's and the reviewer's instructions for later rounds of this piece only.");
		const withConflict = result.offered.filter((s) => s.conflicts.length > 0);
		if (withConflict.length > 0) lines.push(`${plural(withConflict.length, "of them conflicts", "of them conflict")} with something you said: ${withConflict.map((s) => s.title).join("; ")}. The conflicts are under each one.`);
	}
	for (const s of result.offered) {
		lines.push("", `${s.rank}) ${s.title}   [${s.skill}]`, `   Why it is suggested: it helps ${s.serves.join(", ")}, the effect${s.serves.length === 1 ? "" : "s"} you named${s.effects.length > s.serves.length ? ` (it also helps ${s.effects.filter((e) => !s.serves.includes(e)).join(", ")})` : ""}.`, `   It fits when: ${s.fits}`, `   It does not fit when: ${s.not_for}`);
		if (s.requires !== void 0) lines.push(`   It needs from the material: ${s.requires} bungo does not check this; the writer is told to use it only where the material shows it.`);
		lines.push(`   Evidence: ${s.evidence}`, `   Source: ${s.source}`, `   Place: ${s.why_here}`);
		for (const said of s.history.said.slice(-2)) lines.push(`   What you said after round ${said.round ?? "?"} of ${said.story}, which used it: "${clip(said.words)}"`);
		for (const c of s.conflicts) lines.push(c.kind === "stated" ? `   Conflict: ${c.where} says "${c.quote}". This technique works against that. It does not fit when: ${s.not_for}` : `   Conflict: you set it aside before, in ${c.where}${c.quote.trim() !== "" ? `: "${clip(c.quote)}"` : ""}.`);
	}
	if (result.withheld.length > 0) {
		lines.push("", "Withheld, not offered:");
		for (const w of result.withheld) lines.push(`- ${w.title ?? w.skill}   [${w.skill}]: ${w.why}`);
	}
	return lines;
}
// src/host/commands.ts
/**
* The commands, as functions of injected dependencies. The CLI wires real
* ones in; tests pass fakes for hc, the person and the clock.
*
* Who writes what:
* - Workers write only inside their attempt's candidate dir.
* - Only this module writes the ledger, the lock, setup files and evidence,
*   and only after checking what the worker left.
*/
function loadContext(project, storyId, invocation) {
	assertModel();
	const story = loadStory(project, storyId);
	const layers = loadLayers(project, story);
	const lock = loadLock(project);
	const locked = lockedInfo(lock);
	const runs = listRuns(project, storyId);
	const flagsFor = (stage, role) => {
		if (invocation && invocation.stage === stage && invocation.role === role) return invocation.flags;
		const prior = runs.filter((r) => r.stage === stage && r.role === role && r.state !== "failed" && r.state !== "invalid");
		return prior[prior.length - 1]?.with ?? [];
	};
	const compose = (stage, role) => {
		const extra = invocationLayer(flagsFor(stage, role), stage, role);
		return composeRules(extra ? [...layers, extra] : layers, stage, role, locked);
	};
	const standard = loadStandard(project);
	const maxRounds = reviewLoopCap(layers)?.max_rounds ?? null;
	const genre = resolveGenre(layers);
	const modules = resolveModules(layers, genre);
	return {
		project,
		story,
		layers,
		lock,
		runs,
		compose,
		evaluator: createEvaluator({
			story,
			runs: runs.map(summarize),
			compositionDigest: (stage, role) => compose(stage, role).sha256,
			addedGates: (stage) => addedGatesFor(layers, stage),
			maxRounds,
			standardDigest: standard ? standardDigest(standard) : null,
			model: applyModules(STAGE_MODEL, modules.switches)
		}),
		standard,
		maxRounds,
		genre,
		modules,
		topic: storyBrief(layers).topic ?? story.topic ?? null
	};
}
function packetGenre(genre) {
	return genre ? {
		id: genre.id,
		...genre.kind !== void 0 ? { kind: genre.kind } : {},
		...genre.description !== void 0 ? { description: genre.description } : {}
	} : null;
}
function moduleLine(modules) {
	return MODULES.map((id) => `${id} ${modules.switches[id] ? "on" : "off"}${modules.from[id] === "off by default" ? "" : ` (${modules.from[id]})`}`).join(" · ");
}
/** The module a stage of the staged path belongs to, when it is one that can be off. */
const STAGE_MODULE = {
	topic: "research",
	outline: "outline"
};
const STANDARD_FLOW = "To get one: `bungo setup assist standard` (an agent proposes a recommended standard and one or two alternatives), `bungo setup assist standard-review` (an independent review of the proposal), then a person chooses with `bungo setup standard`, at a terminal or relayed (`--relayed-from`, `--pick`, `--verbatim`).";
function noStandard(stage) {
	return `Work of the "${stage}" stage is scored against the project's scoring standard, and this project has none (${STANDARD_REL}). bungo has no standard of its own, so the review cannot run and nothing is started. ${STANDARD_FLOW}`;
}
/**
* A standard reaches the project either through `bungo setup standard`, which
* records that a person chose it, or by being written into the rules dir like
* a layer. bungo uses both and says which one it is looking at.
*/
function standardWarnings(standard) {
	return standard && !fromPerson(standard.source) ? [`The scoring standard in ${STANDARD_REL} carries no record of a person choosing it, at a terminal or relayed; it was written into the rules dir by hand. bungo uses it as it is.`] : [];
}
const NO_ROUND_CAP = "No review-round cap is set. A review loop needs to know when the work goes to a person: add \"review_loop\": {\"max_rounds\": <n>} to a rules layer. bungo has no number of its own.";
function describeStep(step) {
	switch (step.kind) {
		case "human": return [
			`Next: a person has to answer (${step.gate}, stage ${step.stage}).`,
			...step.questions.map((q) => `  - ${q}`),
			`The person, at a terminal: ${step.command}`,
			`Or relay their exact words: ${step.command} ${step.record === "goal" ? `--relayed-from "<where they said it>" ${GOAL_QUESTIONS.map((q) => `--${GOAL_FLAGS[q]} "<their exact words>"`).join(" ")}` : RELAY_HINT}`
		];
		case "dispatch": return [`Next: dispatch the ${step.role} for stage ${step.stage} (round ${step.round}, attempt ${step.attempt}, ${step.reason}).`, `Run: ${step.command}`];
		case "wait": return [`Next: run ${step.run_id} (${step.role}, ${step.stage}) is ${step.state}.`, `Run: ${step.command}`];
		case "adopt": return [`Next: adopt run ${step.run_id} (${step.role}, ${step.stage}).`, `Run: ${step.command}`];
		case "blocked": return [`Blocked at stage ${step.stage}: ${step.reason}`];
		case "unsupported": return [`Stage ${step.stage}: ${step.reason}`];
		case "complete": return ["Every stage is complete."];
	}
}
function sourcesOrNull(project) {
	return exists(project.sourcesFile) ? loadSources(project) : null;
}
function lockStatus(project, lock, ids) {
	if (!lock) return {
		status: "missing",
		drift: []
	};
	const sources = sourcesOrNull(project);
	if (!sources) return {
		status: "no_sources",
		drift: []
	};
	const drift = verifyLock(lock, observeSkills(project, sources, ids), ids);
	return {
		status: drift.length > 0 ? "drift" : "ok",
		drift
	};
}
/** `bungo next`: read state, say what comes next. Never connects to hc, never writes. */
function cmdNext(deps, projectDir, storyId) {
	const project = openProject(projectDir ?? deps.cwd);
	const ctx = loadContext(project, storyId);
	const derivation = ctx.evaluator.derive();
	const step = derivation.step;
	const loop = draftState(ctx.story, ctx.maxRounds);
	const data = {
		story: ctx.story.id,
		revision: ctx.story.revision,
		stage: derivation.stage,
		next_action: step,
		stages: derivation.stages,
		genre: packetGenre(ctx.genre),
		modules: ctx.modules.switches,
		draft: {
			rounds: loop.rounds.length,
			max_rounds: ctx.maxRounds,
			next: loop.next,
			command: draftNextCommand(ctx.story.id, loop),
			...leftOutNow(ctx.story, loop)
		}
	};
	let goalLines = [];
	if (loop.next === "draft" && !loop.latest) {
		let from = null;
		try {
			from = draftGoal(ctx.story, loadSetup(project)).from;
		} catch (error) {
			if (!(error instanceof BungoError)) throw error;
		}
		data["draft"]["goal"] = from;
		if (from === null) goalLines = [
			"Draft loop: no goal on record yet; a round is written for one. Ask the person the three questions and relay each answer word for word:",
			`  bungo goal --story ${ctx.story.id} --relayed-from "<where they said it>" ${GOAL_QUESTIONS.map((q) => `--${GOAL_FLAGS[q]} "<their exact words>"`).join(" ")}`,
			`  or for every piece of the project: ${SETUP_GOAL_RELAY}`
		];
	}
	const text = [
		`Story ${ctx.story.id} (revision ${ctx.story.revision}), stage: ${derivation.stage ?? "done"}`,
		...goalLines,
		...draftLoopLines(ctx.story.id, loop, ctx.maxRounds, ctx.story),
		`Modules: ${moduleLine(ctx.modules)}`,
		"Staged path (optional; `bungo draft` does not need it):",
		...describeStep(step).map((line) => `  ${line}`)
	];
	const warnings = [];
	if (step.kind === "dispatch") {
		const composition = ctx.compose(step.stage, step.role);
		const ids = composition.skills.map((s) => s.id);
		const lock = lockStatus(project, ctx.lock, ids);
		const setup = checkSetup(project, loadSetup(project), ctx.lock, sourcesOrNull(project), step.stage, ids);
		warnings.push(...setup.warnings);
		data["skills"] = composition.skills;
		data["skills_removed"] = composition.removed;
		data["hard_rules"] = composition.hard_rules;
		data["route"] = composition.route ?? null;
		data["lock"] = lock;
		data["setup_blockers"] = setup.blockers;
		if (stageDef(step.stage).scored === true) {
			data["standard"] = ctx.standard ? {
				title: ctx.standard.title,
				sha256: standardDigest(ctx.standard),
				bars: ctx.standard.bars.map((b) => b.id)
			} : null;
			if (!ctx.standard) warnings.push(noStandard(step.stage));
			warnings.push(...standardWarnings(ctx.standard));
		}
		if (roleDef(step.stage, step.role).kind === "review") {
			const cap = reviewLoopCap(ctx.layers);
			data["review_loop"] = cap ?? null;
			if (!cap) warnings.push(`${NO_ROUND_CAP} \`bungo run\` refuses to dispatch a review until then.`);
		}
		text.push("  Skills it will apply:");
		for (const skill of composition.skills) {
			const from = [...new Set(skill.provenance.map((p) => `${p.layer}:${p.layer_id}`))];
			text.push(`    [${skill.axis}] ${skill.id}  (from ${from.join(", ")})`);
		}
		if (composition.skills.length === 0) text.push("    none");
		text.push(composition.route ? `Route: ${composition.route.kind} ${composition.route.model} (${composition.route.effort})` : composition.route_placeholder !== void 0 ? `Route: still a placeholder (${composition.route_placeholder})` : "Route: not configured for this role");
		if (!composition.route) warnings.push(`No agent route is configured for "${step.stage}.${step.role}". \`bungo run\` refuses to dispatch it until a rules layer names one; bungo does not pick a model.`);
		if (lock.status !== "ok") text.push(`Lock: ${lock.status}${lock.drift.map((d) => `\n  ${d.id}: ${d.detail}`).join("")}`);
		for (const blocker of setup.blockers) text.push(`Setup: ${blocker.message}`);
		if (ctx.standard && stageDef(step.stage).scored === true) text.push(`Scoring standard: "${ctx.standard.title}" (${ctx.standard.bars.map((b) => b.id).join(", ")})`);
	}
	for (const warning of warnings) text.push(`Warning: ${warning}`);
	data["warnings"] = warnings;
	return {
		exit: 0,
		data,
		text
	};
}
function draftNextCommand(storyId, loop) {
	switch (loop.next) {
		case "draft": return `bungo draft --story ${storyId}`;
		case "feel": return `bungo feel --story ${storyId}`;
		case "cap": return `bungo accept --story ${storyId}`;
		case "accepted": return `bungo feel --story ${storyId}`;
	}
}
/** Where a story stands in the draft loop, in a line or two. */
function draftLoopLines(storyId, loop, maxRounds, story) {
	const replays = unconfirmedReplays(story);
	const setAside = loop.latest ? replayNotes(story, loop.latest, storyId).filter((line) => line.includes("NOT yours")) : [];
	const { left_out: dropped, previous_left_out: before } = leftOutNow(story, loop);
	return [
		...loopLines(storyId, loop, maxRounds),
		...dropped && loop.next !== "accepted" ? leftOutLines(storyId, dropped, "Draft loop: ") : [],
		...before ? leftOutHistoryLines(storyId, before, "Draft loop: ") : [],
		...setAside.map((line) => `Draft loop: round ${loop.rounds.length}: ${line}`),
		...replays.map((r) => `Draft loop: what was said about round ${r.round} is a replay${r.source.kind === "replay" ? ` (from "${r.source.said_at}")` : ""} that nobody confirmed. The person confirms it or sets it aside: bungo feel --story ${storyId} (at a terminal, or relayed with --replayed-words)`)
	];
}
function loopLines(storyId, loop, maxRounds) {
	const of = maxRounds !== null ? ` of ${maxRounds}` : "";
	switch (loop.next) {
		case "draft": return loop.latest ? [`Draft loop: round ${loop.rounds.length}${of} has ${loop.reaction?.source.kind === "replay" ? "a replayed reaction" : "your reaction"}. For the next round: bungo draft --story ${storyId}`] : [`Draft loop: no round yet. To write one: bungo draft --story ${storyId}`];
		case "feel": return [`Draft loop: round ${loop.rounds.length}${of} waits for you. Say how it reads: bungo feel --story ${storyId} (or accept one: bungo accept --story ${storyId})`];
		case "cap": return [`Draft loop: ${loop.rounds.length} round(s) written, which is the project's cap. Accept the current draft: bungo accept --story ${storyId}, or raise "review_loop": {"max_rounds": <n>} in a rules layer.`];
		case "accepted": return [`Draft loop: you accepted variant ${loop.acceptance?.variant ?? ""} of round ${loop.rounds.length}. Publishing is still yours to do. To reopen it, say what should change: bungo feel --story ${storyId}`];
	}
}
function notNext(step, wanted) {
	return notReady("not_next", `${wanted} is not what comes next. ${describeStep(step).join(" ")}`, { next_action: step });
}
/** `bungo run <stage>`: build the next role's packet, save the intent, hand it to hc, return at once. */
async function cmdRun(deps, projectDir, stageArg, storyId, options) {
	if (!isStage(stageArg)) throw configError("unknown_stage", `Unknown stage "${stageArg}". Stages: ${STAGES.join(", ")}.`);
	const stage = stageArg;
	if (options.role !== void 0 && !isRole(options.role)) throw configError("unknown_role", `Unknown role "${options.role}".`);
	if (!options.dryRun) requireHost(deps.env, "Dispatching a run");
	const project = openProject(projectDir ?? deps.cwd);
	let ctx = loadContext(project, storyId);
	const derivation = ctx.evaluator.derive();
	const step = derivation.step;
	const stageModule = STAGE_MODULE[stage];
	if (stageModule !== void 0 && !ctx.modules.switches[stageModule]) throw configError("module_off", `Stage "${stage}" is the "${stageModule}" module, which is off for this story (${ctx.modules.from[stageModule]}). Switch it on with "modules": {"${stageModule}": true} in a rules layer, or write without it: bungo draft --story ${storyId}`);
	if (derivation.stage !== stage) throw notNext(step, `Stage "${stage}"`);
	if (step.kind !== "dispatch") throw notNext(step, `Dispatching for stage "${stage}"`);
	if (options.role !== void 0 && options.role !== step.role) throw notNext(step, `Role "${options.role}"`);
	const role = step.role;
	if (options.with.length > 0) ctx = loadContext(project, storyId, {
		stage,
		role,
		flags: options.with
	});
	const roleD = roleDef(stage, role);
	const stageD = stageDef(stage);
	const composition = ctx.compose(stage, role);
	if (!composition.route) throw noRoute(composition, `"${stage}.${role}"`);
	const adapter = adapterFor(composition.route.kind);
	const standard = stageD.scored === true ? ctx.standard : null;
	if (stageD.scored === true && !standard) throw configError("no_standard", noStandard(stage));
	if (roleD.kind === "review" && ctx.maxRounds === null) throw configError("no_round_cap", NO_ROUND_CAP);
	if (stage === "topic" && ctx.topic === null) throw notReady("topic_missing", noTopic(storyId));
	if (!ctx.lock) throw conflict("no_lock", `${RULES_DIR}/skills-lock.json does not exist. Run \`bungo lock\` and review it first.`);
	const sources = loadSources(project);
	const closure = skillClosure(ctx.lock, composition.skills.map((s) => s.id));
	const needed = [...closure.selected, ...closure.referenced];
	const drift = verifyLock(ctx.lock, observeSkills(project, sources, needed), needed);
	if (drift.length > 0) throw conflict("lock_drift", `Skills differ from the lock. \`run\` never rewrites the lock; review and run \`bungo lock\`.\n${drift.map((d) => `  ${d.id}: ${d.kind} — ${d.detail}`).join("\n")}`, drift);
	const setup = checkSetup(project, loadSetup(project), ctx.lock, sources, stage, closure.selected);
	const first = setup.blockers[0];
	if (first) {
		if (first.code === "axis_lint_unresolved" || first.code === "voice_contradictions_unresolved") throw checkFailed(first.code, first.message, setup.blockers);
		throw notReady(first.code, setup.blockers.map((b) => b.message).join(" "), setup.blockers);
	}
	const warnings = [
		...closure.warnings,
		...setup.warnings,
		...standardWarnings(standard)
	];
	const expected = ctx.evaluator.expectedInputs(stage, role);
	const missing = Object.entries(expected.items).filter(([, value]) => value === "missing");
	if (missing.length > 0) throw notReady("inputs_missing", `Inputs are missing: ${missing.map(([k]) => k).join(", ")}.`);
	const now = deps.now().toISOString();
	const runId = `${now.slice(0, 10).replaceAll("-", "")}-${stage}-${role}-${deps.randomHex(8)}`;
	const nonce = deps.randomHex(32);
	const candidateDir = candidateRel(step.round, step.attempt);
	const goal = stageD.before.some((g) => g.kind === "goal") ? ctx.evaluator.goalOf(stage) : null;
	const copies = [];
	const inputs = [];
	const addCandidate = (label, dir) => {
		for (const entry of scanDir(dir)) {
			if (entry.type !== "file" || entry.path === "result.json") continue;
			const to = `packet/inputs/${label}/${entry.path}`;
			copies.push({
				from: path.join(dir, ...entry.path.split("/")),
				to
			});
			inputs.push({
				name: `${label}/${entry.path}`,
				path: to,
				sha256: entry.sha256
			});
		}
	};
	for (const need of /* @__PURE__ */ new Set([...roleD.needs, ...roleD.needsAdopted])) {
		const candidate = ctx.evaluator.candidateOf(stage, need);
		const adopted = ctx.evaluator.validAdoption(stage, need);
		if (adopted) addCandidate(`${stage}/${need}`, path.join(project.root, ...adopted.evidence.split("/"), "candidate"));
		else if (candidate) addCandidate(`${stage}/${need}`, frozenDir(project, candidate.run_id));
	}
	for (const earlier of STAGES.slice(0, STAGES.indexOf(stage))) for (const earlierRole of stageDef(earlier).roles) {
		if (earlierRole.kind === "review") continue;
		const adoption = ctx.evaluator.validAdoption(earlier, earlierRole.id);
		if (!adoption) continue;
		addCandidate(`${earlier}/${earlierRole.id}`, path.join(project.root, ...adoption.evidence.split("/"), "candidate"));
	}
	const reviewTargets = (roleD.kind === "review" ? ctx.evaluator.reviewTargets(stage, role) ?? [] : []).map((t) => ({
		role: t.role,
		attempt_id: t.attempt_id,
		tree_sha256: t.tree_sha256,
		run_id: t.run_id
	}));
	const skills = needed.map((id) => {
		const entry = ctx.lock.skills[id];
		if (!entry) throw conflict("skill_not_locked", `Skill "${id}" has no lock entry.`);
		return {
			id,
			axis: entry.axis,
			why: closure.selected.includes(id) ? "selected" : "referenced",
			entry: entry.entry,
			path: `packet/skills/${entry.source.root}/${entry.source.path}`,
			skill_sha256: entry.skill_sha256,
			tree_sha256: entry.tree_sha256
		};
	});
	const goalJson = goal ? `${JSON.stringify({
		id: goal.id,
		answers: goal.answers,
		recorded_at: goal.recorded_at
	}, null, 2)}\n` : null;
	const texts = [];
	const addText = (name, to, value) => {
		const text = typeof value === "string" ? value : `${JSON.stringify(value, null, 2)}\n`;
		texts.push({
			to,
			text
		});
		inputs.push({
			name,
			path: to,
			sha256: sha256(text)
		});
	};
	if (goalJson !== null) addText("goal", "packet/inputs/goal.json", goalJson);
	const view = standard ? standardView(standard) : null;
	const standardSha = standard ? standardDigest(standard) : void 0;
	if (view) addText("standard", "packet/inputs/standard.json", view);
	let revision;
	const failedReview = roleD.kind === "review" ? null : ctx.evaluator.lastFailedReview(stage, role);
	if (failedReview) {
		const about = failedReview.targets.findLast((t) => t.role === role);
		const reviewer = roleDef(stage, failedReview.reviewer_role);
		const failedRounds = ctx.evaluator.failedReviews(stage, role).length;
		addText("revision-notes", "packet/inputs/revision-notes.json", buildRevisionNotes({
			review: failedReview.id,
			reviewerRole: failedReview.reviewer_role,
			previousAttempt: about?.attempt_id ?? "",
			failedRounds,
			maxRounds: ctx.maxRounds,
			scores: failedReview.scores ?? [],
			standard: view,
			doc: readCandidateJson(path.join(project.root, ...failedReview.evidence.split("/"), "candidate"), reviewer.required[0] ?? "")
		}));
		const previous = about ? frozenDir(project, about.run_id) : null;
		if (previous !== null && exists(previous)) addCandidate(`previous/${role}`, previous);
		revision = {
			review: failedReview.id,
			notes: "revision-notes",
			failed_rounds: failedRounds,
			max_rounds: ctx.maxRounds
		};
	}
	const scores = scoresDrafts(stageD, roleD);
	const { packet, package_sha256 } = buildPacket({
		runId,
		round: step.round,
		attempt: step.attempt,
		nonce,
		story: storyId,
		stage,
		role: roleD,
		expectedRevision: ctx.story.revision,
		route: composition.route,
		composition,
		skills,
		goal,
		inputs,
		inputsSha256: expected.sha256,
		reviewTargets: reviewTargets.map(({ run_id: _ignored, ...rest }) => rest),
		candidateDir,
		...view && standardSha !== void 0 ? { standard: {
			view,
			sha256: standardSha,
			input: "standard",
			scores
		} } : {},
		...revision ? { revision } : {},
		topic: ctx.topic,
		genre: packetGenre(ctx.genre)
	});
	const identity = {
		run_id: runId,
		round: step.round,
		attempt: step.attempt
	};
	const prompt = renderPrompt(packet, scores ? SCORED_REVIEW_HINT : CONTRACT_HINTS[roleD.contract]);
	const firstMessage = `Read packet/prompt.md in this directory and do exactly what it says. This is attempt ${attemptId(identity)}.`;
	const argv = adapter.buildArgv({
		model: composition.route.model,
		effort: composition.route.effort,
		permissionMode: resolvePermissionMode(composition.route.permission_mode),
		permissions: {
			sandbox: "agent-default",
			network: role === "researcher" || role === "trend-checker"
		},
		firstMessage,
		cwd: runDirOf(project, runId)
	});
	if (options.dryRun) return {
		exit: 0,
		data: {
			dry_run: true,
			packet,
			package_sha256,
			argv,
			warnings
		},
		text: [
			`Dry run: nothing was written and hc was not contacted.`,
			`Would dispatch ${role} for ${stage} as ${attemptId(identity)}.`,
			`argv: ${JSON.stringify(argv)}`,
			...warnings.map((w) => `Warning: ${w}`)
		]
	};
	const labels = {
		...hcConfig(project).labels,
		bungo_run: runId,
		bungo_attempt: attemptId(identity),
		bungo_story: storyId,
		bungo_stage: stage,
		bungo_role: role
	};
	const { runDir, discoverable, candidateBind } = prepareRunDir(deps, project, adapter, {
		runId,
		candidateDir,
		packet,
		prompt,
		texts,
		copies,
		skills,
		lock: ctx.lock,
		sources
	}, warnings);
	const run = {
		schema: "bungo-run/v1",
		run_id: runId,
		story: storyId,
		stage,
		role,
		round: step.round,
		attempt: step.attempt,
		nonce,
		package_sha256,
		inputs_sha256: expected.sha256,
		state: "prepared",
		created_at: now,
		updated_at: now,
		run_dir: runDir,
		candidate_dir: candidateDir,
		route: packet.route,
		argv,
		with: options.with,
		terminal: {
			name: terminalName(`${stage}-${role}`, runId, step.round, step.attempt),
			labels
		},
		skills,
		inputs: packet.inputs,
		review_targets: reviewTargets,
		goal_id: goal?.id ?? null,
		...standardSha !== void 0 ? { standard_sha256: standardSha } : {},
		discoverable,
		candidate_bind: candidateBind,
		protected: {
			story_revision: ctx.story.revision,
			story_sha256: hashFile(storyFile(project, storyId))
		},
		warnings,
		history: [{
			at: now,
			state: "prepared",
			note: "intent saved before contacting hc"
		}]
	};
	writeJson(stateFile(project, runId), run);
	const started = await startTerminal(deps, project, run);
	return dispatchResult(deps, started, `${role} for ${stage}`, started.warnings);
}
/**
* Why a role cannot be dispatched: no route at all, or only a placeholder
* nobody filled in. The message names the key to add and shows its shape with
* placeholders; it names no model.
*/
function noRoute(composition, what) {
	const key = `${composition.stage}.${composition.role}`;
	const example = `"${key}": {"kind":"<agent cli>","model":"<model>","effort":"<effort>"}`;
	const scope = composition.stage === "copy" ? `A bare "${composition.role}" key applies to the ${composition.role} of every stage.` : `"${composition.stage}.*" routes do not inherit "copy.*"; a bare "${composition.role}" key applies to the ${composition.role} of every stage.`;
	return composition.route_placeholder !== void 0 ? configError("route_not_filled", `The route for ${what} is still a placeholder: ${composition.route_placeholder} in ${RULES_DIR}/layers/. Fill in kind (the agent CLI), model and effort, for example: ${example}. ${scope} bungo does not pick a model.`) : configError("no_route", `No agent route is configured for ${what}. Add "${key}" to "routing" in a rules layer, for example: ${example}. ${scope} bungo does not pick a model.`);
}
function noTopic(storyId) {
	return `Story "${storyId}" has no topic, and this work needs one. Say what the piece is about: bungo story topic --story ${storyId} "<what it is about>", or set "topic" in ${RULES_DIR}/layers/story/${storyId}.json.`;
}
/** The agent's cwd for a run: a folder the host makes for it, outside the project. */
function runDirOf(project, runId) {
	return path.join(runsRoot(project), checkId("run", runId));
}
/**
* Write a run dir: the packet, its inputs and the frozen skills. The run dir
* is the agent's cwd and must not sit inside the project. Adds to `warnings`.
*/
function prepareRunDir(deps, project, adapter, plan, warnings) {
	const root = runsRoot(project);
	const insideProject = path.relative(project.root, root);
	if (insideProject === "" || !insideProject.startsWith("..") && !path.isAbsolute(insideProject)) throw configError("runs_root_in_project", "runs_root must be outside the project, so the ledger and rules are not under an agent's cwd.");
	const runDir = runDirOf(project, plan.runId);
	const inRunDir = (rel) => path.join(runDir, ...rel.split("/"));
	const candidate = inRunDir(plan.candidateDir);
	if (exists(candidate) && fs.readdirSync(candidate).length > 0) throw conflict("candidate_dir_not_empty", `The candidate dir of run ${plan.runId} already holds files; the host dispatches only into an empty dir it made itself.`);
	ensureDir(candidate);
	const candidateBind = dirIdentity(candidate);
	writeJson(inRunDir("packet/work-packet.json"), plan.packet);
	writeFileAtomic(inRunDir("packet/prompt.md"), plan.prompt);
	for (const file of plan.texts) writeFileAtomic(inRunDir(file.to), file.text);
	for (const copy of plan.copies) {
		ensureDir(path.dirname(inRunDir(copy.to)));
		fs.copyFileSync(copy.from, inRunDir(copy.to));
	}
	for (const skill of plan.skills) {
		const entry = plan.lock?.skills[skill.id];
		if (!entry || !plan.sources) continue;
		const from = path.join(rootDir(project, plan.sources, entry.source.root), ...entry.source.path.split("/"));
		const changed = () => {
			throw conflict("lock_drift", `Skill "${skill.id}" changed while freezing its files. Run \`bungo lock\` and review the diff.`);
		};
		if (treeDigest(listSkillFiles(from, project.root, skill.id)) !== entry.tree_sha256) changed();
		for (const file of entry.files) {
			const content = readSkillFile(from, project.root, file.path, skill.id);
			if (content.length !== file.size || sha256(content) !== file.sha256) changed();
			writeFileAtomic(inRunDir(`${skill.path}/${file.path}`), content);
		}
		if (treeDigest(listFiles(inRunDir(skill.path))) !== entry.tree_sha256) changed();
	}
	const discoverable = scanDiscoverable(runDir, deps.home, adapter.discovery);
	const ancestors = discoverable.filter((d) => d.scope === "ancestor");
	if (ancestors.length > 0) {
		const message = `The run dir is not isolated: the agent would load ${ancestors.map((d) => d.path).join(", ")} on its own.`;
		if (project.config.isolation !== "warn") throw configError("run_dir_not_isolated", `${message} Set runs_root in .bungo/config.json to a clean location.`);
		warnings.push(message);
	}
	const ambient = discoverable.filter((d) => d.scope === "home");
	if (ambient.length > 0) warnings.push(`Visible to the agent besides the packet: ${ambient.map((d) => d.path).join(", ")} (recorded in the run state).`);
	return {
		runDir,
		discoverable,
		candidateBind
	};
}
/** Which dir this is on its file system: the same path made again is another dir. */
function dirIdentity(dir) {
	const stat = fs.statSync(dir, { bigint: true });
	return {
		dev: stat.dev.toString(),
		ino: stat.ino.toString()
	};
}
/**
* Bind what is in a candidate dir to the attempt the host dispatched: the dir
* is the one the host made for it, and the packet beside it is the one the
* host recorded. This is what a worker once proved by copying the run id, the
* nonce and the package digest; the host now checks it itself.
*/
function bindingProblems(run, candidateDir) {
	const problems = [];
	if (run.candidate_bind !== void 0 && exists(candidateDir)) {
		const now = dirIdentity(candidateDir);
		if (now.dev !== run.candidate_bind.dev || now.ino !== run.candidate_bind.ino) problems.push("the candidate dir is not the one the host made for this attempt (it was replaced); files are read only from the dir the host dispatched into");
	}
	const packetFile = path.join(run.run_dir, "packet", "work-packet.json");
	let packetDigest = null;
	try {
		packetDigest = digestJson(readJson(packetFile));
	} catch {
		packetDigest = null;
	}
	if (packetDigest !== run.package_sha256) problems.push(packetDigest === null ? "the packet the host dispatched for this attempt is gone from the run dir" : "the packet in the run dir is not the one the host dispatched for this attempt");
	return problems;
}
function watchOptions(project) {
	const hc = hcConfig(project);
	const ms = (seconds, fallback) => seconds !== void 0 ? Math.round(seconds * 1e3) : fallback;
	return {
		startTimeoutMs: ms(hc.start_timeout_seconds, WATCH_DEFAULTS.startTimeoutMs),
		waitTimeoutMs: ms(hc.wait_timeout_seconds, WATCH_DEFAULTS.waitTimeoutMs),
		pollMs: ms(hc.poll_seconds, WATCH_DEFAULTS.pollMs)
	};
}
/**
* End a terminal the host started, tried again while hc answers
* `unavailable` (hc 0.1.23 lists that kind for terminal.kill). A kill that
* still fails is left as it is: the run's state says what happened.
*/
async function endTerminal(deps, project, hc, address) {
	await retryUnavailable(() => hc.kill(address), deps, watchOptions(project).pollMs).catch(() => void 0);
}
/** One progress line, with the local time and its zone in front. */
function say(deps, line) {
	deps.progress(`[${clock(deps.now(), deps.timeZone)}] ${line}`);
}
/**
* Start a prepared run in a terminal of an open hc connection, then look at
* the terminal until the agent shows it is at work. An agent that sits at a
* dialog is not waited for: the run is failed with what is on its screen.
* The run state is already on disk, so whatever happens here can be
* reconciled later by `collect`.
*/
async function launchRun(deps, project, hc, prepared) {
	let run = prepared;
	const env = { [RUN_ENV]: run.run_id };
	for (const name of SCRUBBED_ENV) env[name] = "";
	let sent = false;
	try {
		const hello = await hc.hello();
		const lacking = REQUIRED_METHODS.filter((m) => !hello.methods.includes(m));
		if (lacking.length > 0) {
			run = saveRun(project, run, "failed", `hc ${hello.version} lacks ${lacking.join(", ")}; nothing was started`, deps.now().toISOString());
			throw notReady("hc_capability", `hc ${hello.version} does not offer ${lacking.join(", ")}. Nothing was started.`, { run_id: run.run_id });
		}
		run = {
			...run,
			hc: {
				version: hello.version,
				core_id: hello.core_id
			}
		};
		const tooOld = hcVersionWarning(hello.version);
		if (tooOld !== null && !run.warnings.includes(tooOld)) run = {
			...run,
			warnings: [...run.warnings, tooOld]
		};
		sent = true;
		const watch = watchOptions(project);
		let started;
		let startNote = null;
		try {
			started = await hc.run({
				argv: run.argv,
				cwd: run.run_dir,
				name: run.terminal.name,
				labels: run.terminal.labels,
				env
			});
		} catch (error) {
			if (!(error instanceof HcRpcError)) throw error;
			let found;
			try {
				found = await retryUnavailable(() => hc.list({ bungo_attempt: attemptId(run) }), deps, watch.pollMs);
			} catch (listError) {
				return saveRun(project, run, "delivery_uncertain", `hc refused the start (${error.kind} — ${error.message}) and its terminals could not be listed (${listError instanceof Error ? listError.message : String(listError)}); it may or may not be running`, deps.now().toISOString());
			}
			const match = found[0];
			if (!match) throw new HcRpcError(error.kind, error.rpcCode, `${error.message}; hc lists no terminal for this attempt`);
			started = {
				...match,
				first_message: null
			};
			startNote = `hc answered the start with ${error.kind} (${error.message}), but lists terminal ${match.address} for this attempt (${match.state}); that terminal is this run's, and nothing was started again`;
		}
		run = {
			...run,
			terminal: {
				...run.terminal,
				address: started.address,
				delivered_turn: started.first_message?.turn ?? started.turn,
				...started.first_message ? { first_message_sent: started.first_message.sent } : {}
			}
		};
		run = saveRun(project, run, "dispatched", startNote ?? `hc terminal ${started.address}`, deps.now().toISOString());
		const check = await confirmStarted(hc, {
			address: started.address,
			runId: run.run_id,
			candidateDir: path.join(run.run_dir, ...run.candidate_dir.split("/"))
		}, adapterFor(run.route.kind), deps, {
			timeoutMs: watch.startTimeoutMs,
			pollMs: watch.pollMs
		});
		if (check.started) {
			run = {
				...run,
				terminal: {
					...run.terminal,
					...check.by !== null ? { started_by: check.by } : {},
					...check.trustConfirmed ? { trust_confirmed: true } : {}
				}
			};
			run = saveRun(project, run, "dispatched", `the agent started (seen by its ${check.by})${check.trustConfirmed ? "; the host confirmed its folder-trust dialog for this run dir" : ""}`, deps.now().toISOString());
		} else {
			await endTerminal(deps, project, hc, started.address);
			run = saveRun(project, {
				...run,
				start_screen: screenTail(check.screen),
				...check.prompt !== void 0 ? { start_prompt: check.prompt } : {}
			}, "failed", `the agent did not start: ${check.reason ?? "unknown"}; its terminal ${started.address} was ended`, deps.now().toISOString());
		}
	} catch (error) {
		if (error instanceof BungoError) throw error;
		const at = deps.now().toISOString();
		if (error instanceof HcTransportError && sent) run = saveRun(project, run, "delivery_uncertain", `connection lost while starting: ${error.message}`, at);
		else {
			const note = error instanceof HcRpcError ? `hc refused: ${error.kind} — ${error.message}` : `could not reach hc: ${error instanceof Error ? error.message : String(error)}`;
			const address = run.terminal.address;
			if (address === void 0) run = saveRun(project, run, "failed", `${note}; nothing was started`, at);
			else {
				await endTerminal(deps, project, hc, address);
				run = saveRun(project, run, "failed", `${note}, after terminal ${address} had started; the terminal was ended`, at);
			}
		}
	}
	return run;
}
/** Connect to hc, hand it one prepared run, and close the connection again. */
async function startTerminal(deps, project, prepared) {
	let hc = null;
	try {
		hc = await deps.connectHc(hcConfig(project));
	} catch (error) {
		return saveRun(project, prepared, "failed", `could not reach hc: ${error instanceof Error ? error.message : String(error)}; nothing was started`, deps.now().toISOString());
	}
	try {
		return await launchRun(deps, project, hc, prepared);
	} finally {
		await hc.close().catch(() => void 0);
	}
}
/** Why a run that was not started was not, with the agent's screen when the host saw one. */
function notStartedLines(run) {
	const screen = run.start_screen ?? [];
	return [
		`Run ${run.run_id} was not started: ${run.history[run.history.length - 1]?.note}`,
		...screen.length > 0 ? ["What was on the agent's screen:", ...screen.map((line) => `  | ${line}`)] : [],
		...run.start_prompt !== void 0 ? trustPromptLines(run) : []
	];
}
/** What to do about an agent that sat at a folder-trust or permission dialog. */
function trustPromptLines(run) {
	return [`The ${run.route.kind} agent waited at a dialog that asks a person ("${run.start_prompt}"), and nobody sits at a worker's terminal, so bungo ended it at once instead of waiting.`, `bungo answers only the folder-trust dialog it knows for ${run.route.kind}, in the run dir it made for this run, and only when it can see the trust option selected. Check whether this ${run.route.kind} CLI version shows a different dialog, and report it with the screen above. Do not change the agent's own settings to get past it.`];
}
/** What `run` and `setup assist` report after handing a run to hc. Exit 3: the work is in progress. */
function dispatchResult(deps, run, what, warnings) {
	const collect = `bungo collect --run ${run.run_id}`;
	const text = run.state === "dispatched" ? [`Dispatched ${what} as run ${run.run_id} (terminal ${run.terminal.address}) at ${clock(deps.now(), deps.timeZone)}.`, `The agent works in the background. Later: ${collect}`] : run.state === "delivery_uncertain" ? [`The connection dropped while starting run ${run.run_id}. It may or may not be running.`, `Do not start it again. Reconcile with: ${collect}`] : [...notStartedLines(run), `Fix the cause and run the same command again; a new attempt will be made.`];
	return {
		exit: 3,
		data: {
			run_id: run.run_id,
			attempt_id: attemptId(run),
			run_state: run.state,
			next_action: run.state === "failed" ? "retry" : "collect",
			command: collect,
			...run.start_screen ? { screen: run.start_screen } : {},
			...run.start_prompt !== void 0 ? {
				failure: "agent_trust_prompt",
				prompt: run.start_prompt
			} : {},
			warnings
		},
		text: [...text, ...warnings.map((w) => `Warning: ${w}`)]
	};
}
/** `bungo status`: the host's own run states. Never connects to hc. */
function cmdStatus(deps, projectDir, filter) {
	const project = openProject(projectDir ?? deps.cwd);
	const rows = (filter.run !== void 0 ? [loadAnyRun(project, filter.run)] : [
		...listRuns(project, filter.story),
		...listDraftRuns(project, filter.story),
		...listFeelRuns(project, filter.story),
		...listReframeRuns(project, filter.story),
		...filter.story === void 0 ? listSetupRuns(project) : []
	].sort((a, b) => a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0)).map((r) => ({
		run_id: r.run_id,
		story: isSetupRun(r) ? null : r.story,
		stage: isSetupRun(r) ? SETUP_SCOPE : r.stage,
		...isSetupRun(r) ? { setup_task: r.task } : {},
		...isDraftRun(r) ? {
			draft_round: r.round,
			draft_step: r.step
		} : {},
		role: r.role,
		attempt_id: attemptId(r),
		state: r.state,
		terminal: r.terminal.address ?? null,
		updated_at: r.updated_at,
		problems: r.problems ?? [],
		last_note: r.history[r.history.length - 1]?.note ?? ""
	}));
	return {
		exit: 0,
		data: { runs: rows },
		text: rows.length === 0 ? ["No runs."] : rows.map((r) => `${r.run_id}  ${r.draft_step !== void 0 ? `draft round ${r.draft_round}/${r.draft_step} (${r.role})` : `${r.stage}/${r.setup_task !== void 0 ? `${r.setup_task} (${r.role})` : r.role}`}  ${r.state}  ${stamp(r.updated_at, deps.timeZone)}  ${r.last_note}`)
	};
}
function readCandidateJson(dir, file) {
	try {
		return JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
	} catch {
		return;
	}
}
/**
* `bungo collect` (also `resume`): pick a run up again. Reconciles with hc,
* checks the candidate dir, and freezes a valid candidate into host-owned
* storage. Safe to repeat. Story runs and setup runs are collected the same
* way; they differ in the contract and in what happens once the run is held.
*/
async function cmdCollect(deps, projectDir, runId, options) {
	requireHost(deps.env, "Collecting a run");
	const project = openProject(projectDir ?? deps.cwd);
	const loaded = loadAnyRun(project, runId);
	if (isSetupRun(loaded)) return collectRun(deps, project, loaded, options, setupCollectSpec(project, loaded));
	if (isDraftRun(loaded)) return collectRun(deps, project, loaded, options, {
		...draftCollectSpec(project, loaded),
		held: (run) => ({
			run,
			lines: [`To go on with the round: bungo draft --story ${run.story}`],
			data: {}
		}),
		alreadyHeld: `To go on with the round: bungo draft --story ${loaded.story}`
	});
	if (isFeelRun(loaded)) return collectRun(deps, project, loaded, options, {
		...feelCollectSpec(project, loaded),
		held: (run) => ({
			run,
			lines: [`What it proposes is not recorded yet. To go on: bungo feel --story ${run.story}`],
			data: {}
		}),
		alreadyHeld: `To go on: bungo feel --story ${loaded.story}`
	});
	if (isReframeRun(loaded)) return collectRun(deps, project, loaded, options, {
		...reframeCollectSpec(loaded),
		held: (run) => ({
			run,
			lines: [`What it proposes is not recorded yet. To go on: bungo reframe --story ${run.story} --from ${run.from.kind}`],
			data: {}
		}),
		alreadyHeld: `To go on: bungo reframe --story ${loaded.story} --from ${loaded.from.kind}`
	});
	const role = roleDef(loaded.stage, loaded.role);
	const scored = scoresDrafts(stageDef(loaded.stage), role);
	return collectRun(deps, project, loaded, options, {
		required: role.required,
		optional: role.optional,
		contract: (candidateDir) => {
			const main = role.required[0];
			if (main === void 0 || !main.endsWith(".json")) return [];
			const doc = readCandidateJson(candidateDir, main);
			return [...validateContract(role.contract, doc, {
				goalId: loaded.goal_id,
				reviewTargets: loaded.review_targets.map(({ run_id: _ignored, ...rest }) => rest)
			}), ...scored ? scoreProblems(project, loaded, doc) : []];
		},
		environment: () => {
			return loadStory(project, loaded.story).revision === loaded.protected.story_revision && hashFile(storyFile(project, loaded.story)) !== loaded.protected.story_sha256 ? ["the story's ledger file changed while this run was in flight, without a host write"] : [];
		},
		held: (run, frozen) => {
			const next = loadContext(project, run.story).evaluator.derive().step;
			const judged = scored ? judgeRun(project, run, readCandidateJson(frozen, role.required[0] ?? "")) : null;
			return {
				run,
				lines: [...judged ? scoreLines(judged.view, judged.judgement) : [], ...describeStep(next)],
				data: {
					next_action: next,
					...judged ? {
						verdict: judged.judgement.verdict,
						scores: judged.judgement.bars
					} : {}
				}
			};
		},
		alreadyHeld: `Next: bungo next --story ${loaded.story}`
	});
}
/** The project's standard, if it is still the one this run was given. */
function standardOfRun(project, run) {
	const standard = loadStandard(project);
	return standard && standardDigest(standard) === run.standard_sha256 ? standardView(standard) : null;
}
function scoreProblems(project, run, doc) {
	const view = standardOfRun(project, run);
	return view ? validateScores(doc, view) : ["the project's scoring standard changed since this review was dispatched; run the review again"];
}
/**
* Source refs recorded by the research this run reviewed, read from the
* host's frozen copy of it. Evidence for a data-backed bar counts only when
* it points at one of these: a reviewer cannot bring data of its own.
*/
function researchRefs(project, run) {
	const docs = [];
	for (const target of run.review_targets) {
		const def = stageDef(run.stage).roles.find((r) => r.id === target.role);
		if (!def || def.contract !== "research") continue;
		const frozen = frozenDir(project, target.run_id);
		if (!exists(frozen) || candidateDigest(scanDir(frozen)) !== target.tree_sha256) continue;
		docs.push(readCandidateJson(frozen, def.required[0] ?? ""));
	}
	return evidenceRefs(docs);
}
/** The host's reading of a scored review. Null when the standard changed since it was dispatched. */
function judgeRun(project, run, doc) {
	const view = standardOfRun(project, run);
	return view ? {
		view,
		judgement: judgeScores(doc, view, researchRefs(project, run))
	} : null;
}
function scoreLines(view, judgement) {
	return [`Scored against "${view.title}": ${judgement.verdict}.`, ...judgement.bars.map((b) => `  ${b.bar} [${b.kind}]: ${b.verdict}${b.host_note !== void 0 ? ` — ${b.host_note}` : b.verdict === "fail" ? ` — ${b.notes}` : ""}`)];
}
async function collectRun(deps, project, loaded, options, spec) {
	let run = loaded;
	const runId = run.run_id;
	const done = (exit, lines, extra = {}) => ({
		exit,
		data: {
			run_id: run.run_id,
			attempt_id: attemptId(run),
			run_state: run.state,
			problems: run.problems ?? [],
			...extra
		},
		text: lines
	});
	if (run.state === "held") return done(0, [`Run ${runId} is already collected and held.`, spec.alreadyHeld]);
	if (run.state === "adopted") return done(0, [`Run ${runId} is already adopted.`]);
	if (run.state === "invalid") return done(1, [`Run ${runId} was collected and rejected:`, ...(run.problems ?? []).map((p) => `  - ${p}`)]);
	if (run.state === "failed") return done(1, [`Run ${runId} failed: ${run.history[run.history.length - 1]?.note ?? ""}`]);
	const candidateDir = path.join(run.run_dir, ...run.candidate_dir.split("/"));
	let terminal = null;
	if (!options.offline) {
		let hc = null;
		try {
			const client = await deps.connectHc(hcConfig(project));
			hc = client;
			await client.hello();
			if (run.terminal.address === void 0) {
				const match = (await retryUnavailable(() => client.list({ bungo_attempt: attemptId(run) }), deps, watchOptions(project).pollMs))[0];
				if (match) {
					run = {
						...run,
						terminal: {
							...run.terminal,
							address: match.address
						}
					};
					run = saveRun(project, run, "dispatched", `reconciled: found terminal ${match.address} by label`, deps.now().toISOString());
					terminal = match;
				} else if (!exists(path.join(candidateDir, "result.json"))) {
					run = saveRun(project, run, "failed", "reconciled: hc has no terminal for this attempt; it never started", deps.now().toISOString());
					return done(1, [`Run ${runId} never started (hc has no terminal for it). It is safe to start it again.`]);
				}
			} else {
				const address = run.terminal.address;
				terminal = await retryUnavailable(() => client.get(address), deps, watchOptions(project).pollMs);
			}
		} catch (error) {
			if (error instanceof HcRpcError && error.kind === "not_found") terminal = null;
			else if (error instanceof BungoError) throw error;
			else return done(3, [`Could not reach hc (${error instanceof Error ? error.message : String(error)}). The run state is unchanged.`, `Try again, or judge from the files alone with: bungo collect --run ${runId} --offline`]);
		} finally {
			if (hc) await hc.close().catch(() => void 0);
		}
	}
	const verdict = judgeCompletion(scanDir(candidateDir).some((e) => e.type === "file" && e.path === "result.json"), terminal ? {
		state: terminal.state,
		status: terminal.status
	} : null);
	if (verdict === "running") return done(3, [`Run ${runId} is still working${terminal ? ` (terminal ${terminal.address}, ${terminal.status ?? "no status reported"})` : ""}.`, `Check again later: bungo collect --run ${runId}`], { terminal });
	if (verdict === "ended_without_result") {
		run = saveRun(project, run, "failed", `terminal ended (${terminal?.state}) without a result file for this attempt`, deps.now().toISOString());
		return done(1, [`Run ${runId} ended without a result for attempt ${attemptId(run)}.`]);
	}
	const checked = verifyAndFreeze(deps, project, run, spec);
	run = checked.run;
	if (checked.problems.length > 0) return done(1, [`Run ${runId} was rejected:`, ...checked.problems.map((p) => `  - ${p}`)]);
	const tree = checked.tree;
	const after = spec.held(run, checked.frozen, deps.now().toISOString());
	run = after.run;
	return done(0, [`Run ${runId} collected: candidate verified and held (tree ${tree.slice(0, 12)}).`, ...after.lines], {
		tree_sha256: tree,
		...after.data
	});
}
/**
* Check what a worker left in its candidate dir and, when it holds, copy the
* verified files into host-owned storage and hash the copy again. The run
* ends up `held` or `invalid`; nothing a worker wrote is read from anywhere
* else.
*/
function verifyAndFreeze(deps, project, loaded, spec) {
	let run = loaded;
	const candidateDir = path.join(run.run_dir, ...run.candidate_dir.split("/"));
	const entries = scanDir(candidateDir);
	const problems = [...bindingProblems(run, candidateDir), ...verifyCandidate(entries, {
		required: spec.required,
		optional: spec.optional,
		...DEFAULT_CANDIDATE_LIMITS
	})];
	let notes = [];
	if (problems.length === 0) {
		const present = entries.filter((e) => e.type === "file").map((e) => e.path);
		const identity = {
			run_id: run.run_id,
			round: run.round,
			attempt: run.attempt,
			nonce: run.nonce,
			package_sha256: run.package_sha256
		};
		const result = checkResult(readCandidateJson(candidateDir, RESULT_FILE), identity, present);
		problems.push(...result.problems);
		notes = result.notes;
		problems.push(...spec.contract(candidateDir));
	}
	problems.push(...spec.environment());
	const at = deps.now().toISOString();
	if (problems.length > 0) {
		run = saveRun(project, {
			...run,
			problems
		}, "invalid", `rejected: ${problems.length} problem(s)`, at);
		return {
			run,
			problems
		};
	}
	const frozen = frozenDir(project, run.run_id);
	fs.rmSync(frozen, {
		recursive: true,
		force: true
	});
	copyFiles(candidateDir, frozen, entries.filter((e) => e.type === "file").map((e) => e.path));
	const tree = candidateDigest(entries);
	if (candidateDigest(scanDir(frozen)) !== tree) {
		const changed = ["the candidate changed while it was being copied"];
		run = saveRun(project, {
			...run,
			problems: changed
		}, "invalid", "rejected: changed during freeze", at);
		return {
			run,
			problems: changed
		};
	}
	run = saveRun(project, {
		...run,
		tree_sha256: tree,
		problems: [],
		warnings: [...run.warnings, ...notes]
	}, "held", `candidate verified and frozen (${tree.slice(0, 12)})`, at);
	return {
		run,
		problems: [],
		tree,
		frozen
	};
}
function evidenceRel(story, runId) {
	return `${ROADMAP_DIR}/stories/${story}/evidence/runs/${runId}`;
}
/**
* File a held run as evidence: the verified candidate and a manifest of what
* it was made from. Returns where it is, relative to the project root. The
* manifest holds no absolute path: the run dir in the argv is written as a
* placeholder.
*/
function fileEvidence(project, run, frozen) {
	const evidence = evidenceRel(run.story, run.run_id);
	const evidenceDir = path.join(project.root, ...evidence.split("/"));
	copyFiles(frozen, path.join(evidenceDir, "candidate"), scanDir(frozen).filter((e) => e.type === "file").map((e) => e.path));
	writeJson(path.join(evidenceDir, "manifest.json"), {
		schema: "bungo-run-evidence/v1",
		run_id: run.run_id,
		attempt_id: attemptId(run),
		story: run.story,
		stage: run.stage,
		role: run.role,
		...isDraftRun(run) ? { draft: {
			round: run.round,
			step: run.step
		} } : {},
		...isFeelRun(run) ? { feel: {
			round: run.round,
			reaction: run.reaction
		} } : {},
		...isReframeRun(run) ? { reframe: {
			from: run.from,
			words_sha256: run.words_sha256
		} } : {},
		route: run.route,
		argv: run.argv.map((arg) => arg.split(run.run_dir).join("<run-dir>")),
		package_sha256: run.package_sha256,
		inputs_sha256: run.inputs_sha256,
		tree_sha256: run.tree_sha256,
		hc: run.hc ?? null,
		standard_sha256: isDraftRun(run) || isFeelRun(run) || isReframeRun(run) ? null : run.standard_sha256 ?? null,
		skills_selected_by_bungo: run.skills,
		visible_in_environment: run.discoverable,
		inputs: run.inputs,
		review_targets: run.review_targets,
		write_boundary: "host-verified candidate dir; agent permission flags are not relied on",
		warnings: run.warnings
	});
	return evidence;
}
/**
* `bungo adopt`: the only path from a candidate into the ledger. Gates are
* derived again here from the ledger; nothing the packet or the worker says
* about them is used.
*/
function cmdAdopt(deps, projectDir, runId, expect) {
	requireHost(deps.env, "Adopting a run");
	if (expect === void 0) throw configError("expect_required", "adopt needs --expect <revision> (see `bungo next`).");
	const project = openProject(projectDir ?? deps.cwd);
	const run = loadRun(project, runId);
	const ctx = loadContext(project, run.story);
	if (ctx.story.revision !== expect) throw conflict("revision_conflict", `Story "${run.story}" is at revision ${ctx.story.revision}, expected ${expect}. Re-run \`bungo next\`.`);
	if (run.state === "adopted") return {
		exit: 0,
		data: {
			run_id: runId,
			run_state: "adopted"
		},
		text: [`Run ${runId} is already adopted.`]
	};
	const problems = ctx.evaluator.adoptionProblems(summarize(run));
	if (problems.length > 0) {
		const stale = problems.some((p) => p.startsWith("stale"));
		const message = `Run ${runId} cannot be adopted:\n${problems.map((p) => `  - ${p}`).join("\n")}`;
		throw stale ? conflict("stale_run", message, problems) : notReady("gates_unmet", message, problems);
	}
	const frozen = frozenDir(project, runId);
	if (candidateDigest(scanDir(frozen)) !== run.tree_sha256) throw conflict("frozen_changed", `The frozen candidate of run ${runId} no longer matches its recorded digest. It will not be adopted.`);
	const role = roleDef(run.stage, run.role);
	const main = role.required[0];
	const doc = main !== void 0 ? readCandidateJson(frozen, main) : void 0;
	const targets = run.review_targets.map(({ run_id: _ignored, ...rest }) => rest);
	const scored = scoresDrafts(stageDef(run.stage), role);
	const contractProblems = main !== void 0 && main.endsWith(".json") ? [...validateContract(role.contract, doc, {
		goalId: run.goal_id,
		reviewTargets: targets
	}), ...scored ? scoreProblems(project, run, doc) : []] : [];
	if (contractProblems.length > 0) throw checkFailed("contract", `Run ${runId} fails its contract: ${contractProblems.join("; ")}`, contractProblems);
	const evidence = fileEvidence(project, run, frozen);
	const at = deps.now().toISOString();
	const id = `${role.kind === "review" ? "review" : "adoption"}-${runId}`;
	let record;
	let verdict = null;
	let judged = null;
	if (role.kind === "review") {
		judged = scored ? judgeRun(project, run, doc) : null;
		const stated = statedTargetVerdicts(doc, targets);
		const verdicts = judged ? scoredTargetVerdicts(stated, judged.judgement, targets.map((t) => ({
			role: t.role,
			contract: roleDef(run.stage, t.role).contract
		}))) : stated;
		verdict = judged ? judged.judgement.verdict : doc.verdict;
		record = {
			type: "review",
			id,
			stage: run.stage,
			reviewer_role: run.role,
			reviewer_run_id: run.run_id,
			reviewer_attempt_id: attemptId(run),
			verdict,
			targets: run.review_targets.map((t) => ({
				...t,
				verdict: verdicts[t.role] ?? "fail"
			})),
			...judged && run.standard_sha256 !== void 0 ? {
				standard_sha256: run.standard_sha256,
				scores: judged.judgement.bars
			} : {},
			evidence,
			recorded_at: at
		};
	} else record = {
		type: "adoption",
		id,
		stage: run.stage,
		role: run.role,
		run_id: run.run_id,
		attempt_id: attemptId(run),
		tree_sha256: run.tree_sha256,
		inputs_sha256: run.inputs_sha256,
		package_sha256: run.package_sha256,
		evidence,
		recorded_at: at
	};
	const story = appendRecords(project, run.story, expect, [record]);
	saveRun(project, run, "adopted", `recorded as ${record.type} at revision ${story.revision}`, at);
	const next = loadContext(project, run.story).evaluator.derive().step;
	return {
		exit: 0,
		data: {
			run_id: runId,
			run_state: "adopted",
			record: record.type,
			verdict,
			...judged ? { scores: judged.judgement.bars } : {},
			revision: story.revision,
			evidence,
			next_action: next
		},
		text: [
			role.kind === "review" ? `Recorded the ${run.role}'s review of run ${runId}: ${verdict}.` : `Adopted run ${runId} (${run.role}, ${run.stage}).`,
			...judged ? scoreLines(judged.view, judged.judgement) : [],
			`Story ${run.story} is now at revision ${story.revision}. Evidence: ${evidence}`,
			...describeStep(next)
		]
	};
}
/** `bungo lock`: the only writer of the skills lock. `--check` verifies without writing. */
function cmdLock(deps, projectDir, options) {
	const project = openProject(projectDir ?? deps.cwd);
	const sources = loadSources(project);
	const previous = loadLock(project);
	const lockRel = `${RULES_DIR}/skills-lock.json`;
	if (options.check) {
		if (!previous) throw conflict("no_lock", `${lockRel} does not exist.`);
		const drift = verifyLock(previous, observeSkills(project, sources), [.../* @__PURE__ */ new Set([...Object.keys(previous.skills), ...Object.keys(sources.skills)])]);
		return {
			exit: drift.length > 0 ? 4 : 0,
			data: {
				lock: lockRel,
				status: drift.length > 0 ? "drift" : "ok",
				drift
			},
			text: drift.length > 0 ? [`${lockRel} does not match the skills on disk:`, ...drift.map((d) => `  ${d.id}: ${d.kind} — ${d.detail}`)] : [`${lockRel} matches the skills on disk.`]
		};
	}
	requireHost(deps.env, "Updating the skills lock");
	const observed = observeSkills(project, sources, void 0, true);
	const absent = Object.keys(sources.skills).filter((id) => !observed.some((s) => s.id === id));
	if (absent.length > 0) throw configError("missing_source", `Registered skills were not found on disk: ${absent.join(", ")}.`);
	const { lock, warnings } = buildLock(observed, {
		policy: lockPolicy(sources),
		nameAliases: sources.name_aliases ?? {},
		digestOf: externalDigest(project, sources)
	});
	const before = previous?.skills ?? {};
	const added = Object.keys(lock.skills).filter((id) => !before[id]);
	const removed = Object.keys(before).filter((id) => !lock.skills[id]);
	const changed = Object.keys(lock.skills).filter((id) => before[id] && before[id].tree_sha256 !== lock.skills[id]?.tree_sha256);
	writeJson(project.lockFile, lock);
	return {
		exit: 0,
		data: {
			lock: lockRel,
			skills: Object.keys(lock.skills).length,
			added,
			changed,
			removed,
			warnings
		},
		text: [
			`Wrote ${lockRel}: ${Object.keys(lock.skills).length} skill(s); ${added.length} added, ${changed.length} changed, ${removed.length} removed.`,
			...changed.map((id) => `  changed: ${id}`),
			...warnings.map((w) => `Warning: ${w}`),
			"Review the diff and commit it. Work built on changed skills is now stale."
		]
	};
}
async function askAnswers(human, fallbacks) {
	const answers = {};
	const kept = [];
	for (const question of GOAL_QUESTIONS) {
		const fallback = fallbacks[question];
		if (fallback !== void 0) human.say(`${fallback.from === "story" ? "This piece's earlier answer" : "Project default"}: ${fallback.value}\n(press Enter to keep it, or type what you want for this piece)`);
		const typed = await human.ask(GOAL_QUESTION_TEXT[question]);
		if (typed.trim() === "") {
			if (fallback === void 0) throw notReady("goal_incomplete", `No answer for "${GOAL_QUESTION_TEXT[question]}". Nothing was recorded.`);
			answers[question] = fallback.value;
			kept.push(question);
		} else answers[question] = typed;
	}
	return {
		answers,
		kept
	};
}
const MAX_RELAY_BYTES = 262144;
/** How the relayed form of a command is written, for messages that name it. */
const RELAY_HINT = "--relayed-from \"<where they said it>\" --verbatim \"<their exact words>\"";
/** The text of a file an agent relays a person's words in, as it is on disk. */
function readRelayFile(deps, name) {
	const file = path.resolve(deps.cwd, name);
	if (!exists(file) || !fs.statSync(file).isFile()) throw configError("relay_missing", `There is no file "${name}".`);
	if (fs.statSync(file).size > MAX_RELAY_BYTES) throw configError("relay_too_large", `"${name}" is larger than ${MAX_RELAY_BYTES / 1024} kB.`);
	return fs.readFileSync(file, "utf8");
}
/**
* Answers relayed in one file, for a command that takes several answers (a
* goal): a JSON object with exactly the given keys, each the person's words
* for one question as a non-empty string. Each answer is taken as it is; a
* file without one of the keys is refused, because a file is the whole
* answer and nothing in it is read as "keep the default".
*/
function relayedAnswersFile(deps, name, keys, template) {
	const shape = `{${keys.map((k) => `"${k}": "<their exact words>"`).join(", ")}}`;
	const refuse = (why) => {
		throw configError("answers_file_invalid", `${why} --verbatim-file for answers takes a JSON object with one key per answer, each the person's exact words: ${shape}. Without the file: ${template}. Nothing was recorded.`);
	};
	let raw;
	try {
		raw = JSON.parse(readRelayFile(deps, name));
	} catch (error) {
		if (error instanceof BungoError) throw error;
		return refuse(`"${name}" is not JSON.`);
	}
	if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return refuse(`"${name}" does not hold a JSON object.`);
	const record = raw;
	const unknown = Object.keys(record).filter((k) => !keys.includes(k));
	if (unknown.length > 0) refuse(`"${name}" has key(s) a goal does not take: ${unknown.map((k) => `"${k}"`).join(", ")}.`);
	const answers = {};
	for (const key of keys) {
		const value = record[key];
		if (typeof value !== "string" || value.trim() === "") refuse(`"${name}" has no answer for "${key}".`);
		answers[key] = value;
	}
	return answers;
}
/**
* The person's words as an agent relayed them, with where they were said.
* Null when the command was given no relay at all. The words are taken as
* they are: bungo cannot tell a quote from a summary, so the one who relays
* is told, every time, that only the person's exact words belong here.
*/
function relayed(deps, options, action, template) {
	if (options.relayedFrom === void 0 && options.verbatim === void 0 && options.verbatimFile === void 0) return null;
	const from = requireRelay(deps.env, action, options.relayedFrom, template);
	if (options.verbatim !== void 0 && options.verbatimFile !== void 0) throw configError("relay_one_verbatim", "Give the person's words once: as --verbatim, or in a file with --verbatim-file.");
	let words = options.verbatim;
	if (options.verbatimFile !== void 0) words = readRelayFile(deps, options.verbatimFile).replace(/\s+$/, "");
	if (words === void 0 || words.trim() === "") throw configError("relay_needs_verbatim", `${action} from relayed words needs the words themselves: --verbatim "<their exact words>" or --verbatim-file <file>. Pass on what the person said, word for word; a summary or your own wording is not theirs.${template !== void 0 ? ` The relayed form: ${template}.` : ""} Nothing was recorded.`);
	return {
		from,
		words
	};
}
/** The flag each answer of a goal is relayed with. */
const GOAL_FLAGS = {
	audience: "audience",
	desired_action: "desired-action",
	takeaway: "takeaway"
};
/**
* The answers of a goal as the agent the person talks to relayed them: each
* in its own flag, or all of them in one JSON file (`--verbatim-file`). Each
* answer is stored as it was given. An answer not given keeps the previous
* one (the project's default goal), as Enter does at a terminal; without one
* it is refused. `--verbatim` is refused: a goal is several answers, and one
* block of words would leave bungo to split them. The digest of the source
* covers the answers that were given, under their keys.
*/
function relayedAnswers(deps, options, ask) {
	if (options.verbatim !== void 0) throw configError("goal_takes_answers", [
		`A goal is ${ask.keys.length} answers, one per question, so it takes no --verbatim. Put the person's exact words for each question in its own flag:`,
		`  ${ask.template}`,
		...ask.keys.map((k) => `  --${ask.flags[k]}: ${ask.labels[k]}`),
		`Or put all of them in one JSON file and pass --verbatim-file <file>: {${ask.keys.map((k) => `"${ask.flags[k]}": "<their exact words>"`).join(", ")}}.`,
		`${ask.note} Nothing was recorded.`
	].join("\n"));
	const from = requireRelay(deps.env, ask.action, options.relayedFrom, ask.template);
	let said = ask.said;
	const flagged = ask.keys.filter((k) => (ask.said[k] ?? "").trim() !== "");
	if (options.verbatimFile !== void 0) {
		if (flagged.length > 0) throw configError("relay_one_verbatim", "Give the answers once: each in its own flag, or all of them in a file with --verbatim-file. Nothing was recorded.");
		const file = relayedAnswersFile(deps, options.verbatimFile, ask.keys.map((k) => ask.flags[k]), ask.template);
		said = Object.fromEntries(ask.keys.map((k) => [k, file[ask.flags[k]]]));
	}
	const given = ask.keys.filter((k) => (said[k] ?? "").trim() !== "");
	const extra = ask.extra ?? [];
	if (given.length === 0 && extra.length === 0) throw configError("relay_needs_verbatim", `${ask.action} from relayed words needs the words themselves: ${ask.template}. Pass on what the person said, word for word; a summary or your own wording is not theirs. Nothing was recorded.`);
	const answers = {};
	const kept = [];
	for (const key of ask.keys) {
		const value = said[key];
		const before = ask.previous?.[key];
		if (value !== void 0 && value.trim() !== "") answers[key] = value;
		else if (before !== void 0) {
			answers[key] = before;
			kept.push(key);
		} else throw configError("goal_incomplete", `No answer for "${ask.labels[key]}" (--${ask.flags[key]}), and ${ask.noPrevious}. The relayed form: ${ask.template}. Nothing was recorded.`);
	}
	return {
		answers,
		kept,
		source: relayedSource(from, JSON.stringify([...given.map((key) => [key, answers[key]]), ...extra]))
	};
}
/**
* `bungo goal`: record the person's goal for a piece, in their own words.
* Required before any copy draft. The words are typed at a terminal, or
* relayed word for word by the agent the person talks to.
*/
async function cmdGoal(deps, projectDir, storyId, stageArg, options = {}) {
	if (!isStage(stageArg)) throw configError("unknown_stage", `Unknown stage "${stageArg}".`);
	const project = openProject(projectDir ?? deps.cwd);
	if (!stageDef(stageArg).before.some((g) => g.kind === "goal")) throw configError("no_goal_gate", `Stage "${stageArg}" does not take a goal.`);
	const given = GOAL_QUESTIONS.filter((q) => (options.answers?.[q] ?? "").trim() !== "");
	const effectsGiven = options.effects ?? [];
	const relayGiven = options.relayedFrom !== void 0 || options.verbatim !== void 0 || options.verbatimFile !== void 0 || given.length > 0 || effectsGiven.length > 0 && !deps.human.interactive;
	const goalRelay = `bungo goal --story ${storyId} --relayed-from "<where they said it>" ${GOAL_QUESTIONS.map((q) => `--${GOAL_FLAGS[q]} "<their exact words>"`).join(" ")}`;
	let answers;
	let kept;
	let source = HUMAN_SOURCE;
	const story = loadStory(project, storyId);
	const setup = loadSetup(project);
	const earlier = latestGoal(story.records, stageArg);
	const fallbacks = goalFallbacks(earlier, setup.goal?.answers ?? null);
	let catalog = [];
	if (effectsGiven.length > 0) catalog = loadTechniques(project, loadLayers(project, story));
	let effects = effectsGiven.length > 0 ? knownEffects(catalog, effectsGiven) : [];
	if (relayGiven) {
		const previous = {};
		for (const question of GOAL_QUESTIONS) {
			const fallback = fallbacks[question];
			if (fallback !== void 0) previous[question] = fallback.value;
		}
		const relay = relayedAnswers(deps, options, {
			action: "Recording a goal",
			keys: GOAL_QUESTIONS,
			flags: GOAL_FLAGS,
			labels: GOAL_QUESTION_TEXT,
			said: options.answers ?? {},
			previous,
			template: goalRelay,
			note: `A longer note of theirs about the piece is material, not a goal: save their exact words in a file and attach it with bungo story add-material --story ${storyId} <file> --kind direction.`,
			noPrevious: "neither this story nor the project's default goal has an answer to keep",
			...effects.length > 0 ? { extra: [["effects", effects]] } : {}
		});
		answers = relay.answers;
		kept = relay.kept;
		source = relay.source;
	} else {
		requirePerson(deps.human, deps.env, "Recording a goal", goalRelay);
		heading(deps.human, `Goal for story ${storyId}`, ["Your words are recorded exactly as typed."]);
		({answers, kept} = await askAnswers(deps.human, fallbacks));
		await confirm(deps.human, [...goalSummary(answers), ...effects.length > 0 ? [`the effect you want: ${effects.join(", ")}`] : []], "goal_declined");
	}
	const keptEffects = effects.length === 0 && (earlier?.effects ?? []).length > 0;
	if (keptEffects) effects = [...earlier?.effects ?? []];
	const keptStory = kept.filter((q) => fallbacks[q]?.from === "story");
	const at = deps.now().toISOString();
	const record = {
		type: "goal",
		id: `goal-${stageArg}-${deps.randomHex(8)}`,
		stage: stageArg,
		answers,
		kept_project_default: kept.filter((q) => fallbacks[q]?.from === "project-default"),
		...earlier !== null && keptStory.length > 0 ? { kept_story_goal: {
			id: earlier.id,
			answers: keptStory
		} } : {},
		...effects.length > 0 ? { effects } : {},
		...keptEffects && earlier !== null ? { kept_effects_from: earlier.id } : {},
		source,
		recorded_at: at
	};
	const next = appendRecords(project, storyId, story.revision, [record]);
	let suggestion = null;
	if (effects.length > 0 && stageArg === "copy") {
		if (catalog.length === 0) catalog = loadTechniques(project, loadLayers(project, next));
		suggestion = suggestFor(project, next, loadLayers(project, next), catalog, effects);
	}
	return {
		exit: 0,
		data: {
			story: storyId,
			goal: record,
			revision: next.revision,
			...suggestion ? { suggestion } : {}
		},
		text: [
			...recorded([
				`goal ${record.id} for story ${storyId} (revision ${next.revision}), ${sourceText(source)}`,
				...source.kind === "relayed" ? goalSummary(answers) : [],
				...effects.length > 0 ? [`the effect you want: ${effects.join(", ")}${keptEffects ? " (kept from this piece's earlier goal)" : ""}`] : []
			], []),
			...suggestion ? [
				"",
				...suggestionLines(suggestion),
				""
			] : [],
			...recorded([], suggestion && suggestion.offered.length > 0 ? [`show the person these, then relay what they pick: ${pickTemplate(storyId)}`, `or write without one: bungo draft --story ${storyId}`] : [`bungo draft --story ${storyId}   (or, on the staged path: bungo next --story ${storyId})`])
		]
	};
}
/**
* The technique principles a story's layers offer, each read from its skill's
* entry file and checked against the lock. One that cannot be offered now
* carries the reason in `problem`; nothing is refused for it here.
*/
function loadTechniques(project, layers) {
	const offered = offeredTechniques(layers);
	if (offered.length === 0) return [];
	const sources = loadSources(project);
	const lock = loadLock(project);
	return offered.map(({ skill, offered_by }) => {
		const base = {
			skill,
			offered_by,
			tree_sha256: lock?.skills[skill]?.tree_sha256 ?? null
		};
		const source = sources.skills[skill];
		if (!source) return {
			...base,
			meta: null,
			problem: `it is not registered in ${RULES_DIR}/skill-sources.json`
		};
		if (source.axis !== "principles") return {
			...base,
			meta: null,
			problem: `it is registered on the ${source.axis} axis; a technique principle is a principles skill`
		};
		let text;
		try {
			text = readSkillFile(path.join(rootDir(project, sources, source.root), ...source.path.split("/")), project.root, source.entry ?? "SKILL.md", skill).toString("utf8");
		} catch (error) {
			if (error instanceof BungoError) return {
				...base,
				meta: null,
				problem: error.message
			};
			if (error.code === "ENOENT") return {
				...base,
				meta: null,
				problem: "its entry file does not exist"
			};
			throw error;
		}
		const parsed = parseTechnique(text);
		if (!parsed.meta) return {
			...base,
			meta: null,
			problem: parsed.problems.length > 0 ? parsed.problems.join("; ") : "its entry file has no technique: block in its front matter"
		};
		if (!lock || base.tree_sha256 === null) return {
			...base,
			meta: parsed.meta,
			problem: "it is not in the skills lock; run `bungo lock`"
		};
		const drift = verifyLock(lock, observeSkills(project, sources, [skill]), [skill]);
		if (drift.length > 0) return {
			...base,
			meta: parsed.meta,
			problem: `it changed since the skills lock (${drift.map((d) => d.kind).join(", ")}); review it and run \`bungo lock\``
		};
		return {
			...base,
			meta: parsed.meta
		};
	});
}
/** The effects a catalog offers, as one line for a person. */
function effectList(catalog) {
	const effects = effectsOf(catalog);
	return effects.length === 0 ? "none (no technique principle is offered)" : effects.map((e) => `${e.name} (${e.techniques.length})`).join(", ");
}
const NO_TECHNIQUES = "No rules layer of this story offers a technique principle. A layer offers them with \"techniques\": [\"<skill id>\", ...]; each is a principles skill whose entry file has a technique: block in its front matter.";
/** Effects a person named, checked against the catalog. Anything unknown is refused and nothing is recorded. */
function knownEffects(catalog, named) {
	const { known, unknown } = matchEffects(catalog, named);
	if (unknown.length > 0) throw configError("effect_unknown", `${unknown.map((u) => `"${u}"`).join(", ")} ${unknown.length === 1 ? "is not an effect" : "are not effects"} of the technique principles this story is offered. Effects: ${effectList(catalog)}. An effect is named exactly as listed.${catalog.length === 0 ? ` ${NO_TECHNIQUES}` : ""} Nothing was recorded.`, {
		unknown,
		effects: effectsOf(catalog)
	});
	return known;
}
/**
* The person's own words a technique's `clashes` are looked for in: the
* answers of the story's goal and the entries of their confirmed feedback.
*/
function personTexts(story) {
	const out = [];
	const goal = latestGoal(story.records, "copy");
	if (goal) for (const question of GOAL_QUESTIONS) out.push({
		where: `your goal (${GOAL_LABEL[question]})`,
		text: goal.answers[question]
	});
	for (const record of story.records) {
		if (record.type !== "reaction") continue;
		const feedback = feedbackOf(story, record.id);
		if (!feedbackConfirmed(feedback)) continue;
		for (const entry of feedback?.entries ?? []) out.push({
			where: `your feedback on round ${record.round} (${FIELD_TEXT[entry.field].label})`,
			text: entry.text
		});
	}
	return out;
}
const GOAL_LABEL = {
	audience: "who it is for",
	desired_action: "what they should do",
	takeaway: "what they take away"
};
/** The stories whose decisions about techniques count for this one: the same brand, this one included. */
function historyStories(project, story) {
	const out = [];
	for (const id of listStoryIds(project)) {
		if (id === story.id) {
			out.push({
				id,
				records: story.records
			});
			continue;
		}
		try {
			const other = loadStory(project, id);
			if (other.brand === story.brand) out.push({
				id,
				records: other.records
			});
		} catch (error) {
			if (!(error instanceof BungoError)) throw error;
		}
	}
	return out;
}
function suggestFor(project, story, layers, catalog, effects) {
	return suggestTechniques({
		catalog,
		effects,
		words: personTexts(story),
		hasMaterial: (story.material ?? []).length > 0 || layers.some((l) => (l.material ?? []).length > 0),
		history: historyStories(project, story)
	});
}
/** The effects a suggestion is for: the ones given, else the ones on the story's goal. */
function effectsToSuggest(storyId, story, catalog, given) {
	if (given.length > 0) return knownEffects(catalog, given);
	const effects = latestGoal(story.records, "copy")?.effects ?? [];
	if (effects.length === 0) throw notReady("no_effect", `The goal of story ${storyId} names no effect, so there is nothing to suggest for. Effects: ${effectList(catalog)}. The person names one with their goal: bungo goal --story ${storyId} --relayed-from "<where they said it>" --effect <name>. To look before that: bungo technique suggest --story ${storyId} --effect <name>.${catalog.length === 0 ? ` ${NO_TECHNIQUES}` : ""}`, { effects: effectsOf(catalog) });
	return effects;
}
/** A technique as `technique list` shows it. */
function techniqueView(t) {
	return {
		skill: t.skill,
		offered_by: t.offered_by,
		tree_sha256: t.tree_sha256,
		...t.meta ? t.meta : {},
		...t.problem !== void 0 ? { problem: t.problem } : {}
	};
}
function pickTemplate(storyId) {
	return `bungo technique pick --story ${storyId} --relayed-from "<where they said it>" --pick-text "<the title, as shown>"... [--skip-text "<the title, as shown>"]... --verbatim "<their exact words>"`;
}
/** The latest pick of a story, in one line. */
function choiceLine(choice) {
	if (!choice) return "No technique principle is picked for this story yet.";
	if (choice.picked.length === 0) return `The latest choice (${choice.id}, ${choice.recorded_at.slice(0, 10)}) picked none, so later rounds use none.`;
	return `Picked now (${choice.id}, ${choice.recorded_at.slice(0, 10)}): ${choice.picked.map((p) => p.title).join("; ")}. Later rounds' writer and reviewer are given these.`;
}
const TECHNIQUE_ACTIONS = [
	"list",
	"suggest",
	"pick"
];
/**
* `bungo technique <action>`: technique principles, for the effect a person
* wants a piece to have. `list` and `suggest` read and record nothing; an
* agent runs them without asking. `pick` records the person's own choice,
* typed at a terminal or relayed word for word, and only that choice puts a
* technique into a round (docs/design/bungo-design.md D-20).
*/
async function cmdTechnique(deps, projectDir, action, options = {}) {
	if (!TECHNIQUE_ACTIONS.includes(action)) throw configError("unknown_action", `Unknown action "${action}". bungo technique ${TECHNIQUE_ACTIONS.join(" | ")}. See bungo technique --help.`);
	const project = openProject(projectDir ?? deps.cwd);
	const given = options.effects ?? [];
	if (action === "list") {
		const story = options.story !== void 0 ? loadStory(project, options.story) : null;
		const layers = story ? loadLayers(project, story) : [loadSharedLayer(project)];
		const scope = story ? `story ${story.id}'s rules layers` : "the shared layer";
		const catalog = loadTechniques(project, layers);
		const wanted = given.length > 0 ? knownEffects(catalog, given) : [];
		const shown = wanted.length > 0 ? catalog.filter((t) => t.meta?.effects.some((e) => wanted.includes(e)) ?? false) : catalog;
		const text = [];
		if (catalog.length === 0) text.push(NO_TECHNIQUES);
		else {
			text.push(`${catalog.length} technique principle${catalog.length === 1 ? " is" : "s are"} offered by ${scope}${wanted.length > 0 ? `; ${shown.length} help${shown.length === 1 ? "s" : ""} ${wanted.join(", ")}` : ""}. They are suggestions: none is used until a person picks it for a story.`, `Effects: ${effectList(catalog)}.`, "");
			for (const t of shown) {
				text.push(`- ${t.meta?.title ?? t.skill}   [${t.skill}]`);
				if (t.meta) text.push(`  helps: ${t.meta.effects.join(", ")}`, `  fits: ${t.meta.fits}`, `  evidence: ${t.meta.evidence}`);
				if (t.problem !== void 0) text.push(`  not offered now: ${t.problem}`);
			}
			text.push("", `Next: bungo technique suggest --story <id> [--effect <name>]   (reads only; ranks them for one story)`);
		}
		return {
			exit: 0,
			data: {
				scope: story ? { story: story.id } : { layer: "shared" },
				effects: effectsOf(catalog),
				...wanted.length > 0 ? { filter: wanted } : {},
				techniques: shown.map(techniqueView)
			},
			text
		};
	}
	if (options.story === void 0) throw configError("missing_option", `--story is required for bungo technique ${action}.`);
	const storyId = options.story;
	const story = loadStory(project, storyId);
	const layers = loadLayers(project, story);
	const catalog = loadTechniques(project, layers);
	const effects = effectsToSuggest(storyId, story, catalog, given);
	const result = suggestFor(project, story, layers, catalog, effects);
	const current = latestTechniqueChoice(story.records);
	const template = pickTemplate(storyId);
	if (action === "suggest") return {
		exit: 0,
		data: {
			story: storyId,
			effects,
			suggestion: result,
			choice: current
		},
		text: [
			...suggestionLines(result),
			"",
			choiceLine(current),
			...result.offered.length > 0 ? [
				"",
				"Show the person these, then pass on what they picked, each by its title as shown, and their reply word for word:",
				`  ${template}`,
				`  bungo technique pick --story ${storyId} --relayed-from "<where they said it>" --pick-none --verbatim "<their exact words>"   (none)`
			] : []
		]
	};
	const what = "Recording which technique principles the person picked";
	const pickText = options.pickText ?? [];
	const skipText = options.skipText ?? [];
	const decided = pickText.length > 0 || skipText.length > 0 || options.pickNone === true;
	const relay = relayed(deps, options, what, template);
	if (!relay && decided) requireRelay(deps.env, what, void 0, template);
	requireHost(deps.env, what);
	const offered = result.offered;
	const listing = offered.map((s) => listItem(String(s.rank), s.title, [`helps: ${s.serves.join(", ")}  [${s.skill}]`, ...s.conflicts.map((c) => c.kind === "stated" ? `conflict: ${c.where} says "${c.quote}"` : `conflict: you set it aside before (${c.where})`)]));
	const items = offered.map((s) => ({
		number: String(s.rank),
		text: s.title,
		skill: s.skill,
		serves: s.serves
	}));
	const scope = {
		action: what,
		template,
		noun: "technique",
		of: "the techniques suggested now",
		texts: offered.map((s) => s.title),
		numbers: offered.map((s) => String(s.rank)),
		listing,
		items
	};
	if (!relay) requireTerminalOr(deps, what, template, [`For the effect${effects.length === 1 ? "" : "s"} ${effects.join(", ")}, these technique principles are suggested. The person picks the ones to use (--pick-text), may set some aside (--skip-text), or picks none (--pick-none).`, ...listing], {
		effects,
		items
	});
	else if (!decided) throw decisionRequired(what, template, listing);
	const item = (s, byContent) => ({
		skill: s.skill,
		title: s.title,
		tree_sha256: s.tree_sha256,
		...byContent ? { matched_by: "content" } : {}
	});
	const picked = [];
	const setAside = [];
	let words;
	let source;
	if (relay) {
		if (options.pickNone === true && (pickText.length > 0 || skipText.length > 0)) throw configError("invalid_pick", "--pick-none picks none, so it cannot be given with --pick-text or --skip-text. Nothing was recorded.");
		const pickedAt = new Set(pickText.map((t) => pickByText(scope, "pick-text", t)));
		const skippedAt = new Set(skipText.map((t) => pickByText(scope, "skip-text", t)));
		const both = [...pickedAt].filter((i) => skippedAt.has(i));
		if (both.length > 0) throw configError("invalid_pick", `${both.map((i) => `"${offered[i]?.title ?? ""}"`).join(", ")} is named both as picked and as set aside. Nothing was recorded.`);
		offered.forEach((s, i) => {
			if (pickedAt.has(i)) picked.push(item(s, true));
			if (skippedAt.has(i)) setAside.push(item(s, true));
		});
		words = relay.words;
		source = relayedSource(relay.from, relay.words);
	} else {
		heading(deps.human, `Technique principles for story ${storyId}`, ["Your answers are recorded exactly as typed. Nothing is used until you pick it."]);
		for (const line of suggestionLines(result)) deps.human.say(line);
		const answers = [];
		for (const s of offered) {
			const answer = await deps.human.ask(`${s.rank}) ${s.title}: type y to use it, n to set it aside, or press Enter to leave it.`);
			const said = answer.trim().toLowerCase();
			if (said === "") continue;
			if (/^(y|yes|use)\b/.test(said)) picked.push(item(s, false));
			else if (/^(n|no|skip)\b/.test(said)) setAside.push(item(s, false));
			else throw notReady("choice_unclear", `"${answer}" is not y, n or Enter. Nothing was recorded.`);
			answers.push(`${s.title}: ${answer}`);
		}
		const why = await deps.human.ask("In your own words, why? (press Enter to skip)");
		words = why.trim() !== "" ? why : answers.join("\n");
		source = HUMAN_SOURCE;
		await confirm(deps.human, [picked.length > 0 ? `use: ${picked.map((p) => p.title).join("; ")}` : "use none: later rounds of this piece use no technique principle", ...setAside.length > 0 ? [`set aside: ${setAside.map((p) => p.title).join("; ")}`] : []], "choice_declined");
	}
	const record = {
		type: "technique-choice",
		id: `technique-${deps.randomHex(8)}`,
		effects,
		offered: offered.map((s) => item(s, false)),
		picked,
		set_aside: setAside,
		words,
		source,
		recorded_at: deps.now().toISOString()
	};
	const next = appendRecords(project, storyId, story.revision, [record]);
	return {
		exit: 0,
		data: {
			story: storyId,
			choice: record,
			revision: next.revision
		},
		text: recorded([
			`technique choice ${record.id} for story ${storyId} (revision ${next.revision}), ${sourceText(source)}`,
			picked.length > 0 ? `use: ${picked.map((p) => p.title).join("; ")}` : "use none: later rounds of this piece use no technique principle",
			...setAside.length > 0 ? [`set aside: ${setAside.map((p) => p.title).join("; ")}`] : [],
			"The writer and the reviewer of the next rounds are given what was picked; earlier rounds are unchanged."
		], [`bungo draft --story ${storyId}`])
	};
}
function goalSummary(answers) {
	return [
		`who it is for: "${brief(answers.audience)}"`,
		`what they should do: "${brief(answers.desired_action)}"`,
		`what they take away: "${brief(answers.takeaway)}"`
	];
}
const SETUP_GOAL_KEYS = [
	"channel",
	"language",
	...GOAL_QUESTIONS
];
const SETUP_GOAL_FLAGS = {
	channel: "channel",
	language: "language",
	...GOAL_FLAGS
};
const SETUP_GOAL_TEXT = {
	channel: "Which channel is this project for?",
	language: "Which language does it publish in?",
	...GOAL_QUESTION_TEXT
};
const SETUP_GOAL_RELAY = `bungo setup goal --relayed-from "<where they said it>" ${SETUP_GOAL_KEYS.map((k) => `--${SETUP_GOAL_FLAGS[k]} "<their exact words>"`).join(" ")}`;
/** True when `bungo setup goal` was given any part of the relayed form. */
function setupGoalRelayGiven(options) {
	return options.relayedFrom !== void 0 || options.verbatim !== void 0 || options.verbatimFile !== void 0 || options.channel !== void 0 || options.language !== void 0 || Object.values(options.answers ?? {}).some((v) => v !== void 0);
}
/**
* The project's default goal as the agent the person talks to relayed it:
* the channel, the language and the three answers, each the person's own
* words. One that is not given keeps what the project already has, as at a
* terminal; without it the goal is refused (`goal_incomplete`).
*/
function relaySetupGoal(deps, project, setup, options) {
	const previous = setup.goal ? {
		channel: setup.goal.project.channel,
		language: setup.goal.project.language,
		...setup.goal.answers
	} : null;
	const relay = relayedAnswers(deps, options, {
		action: "Recording the project's default goal",
		keys: SETUP_GOAL_KEYS,
		flags: SETUP_GOAL_FLAGS,
		labels: SETUP_GOAL_TEXT,
		said: {
			...options.channel !== void 0 ? { channel: options.channel } : {},
			...options.language !== void 0 ? { language: options.language } : {},
			...options.answers
		},
		previous,
		template: SETUP_GOAL_RELAY,
		note: "One piece's own goal is recorded with bungo goal --story <id>.",
		noPrevious: "the project has no default goal yet to keep it from"
	});
	const { channel, language, ...answers } = relay.answers;
	const goal = {
		schema: "bungo-setup-goal/v1",
		project: {
			channel,
			language
		},
		answers,
		...relay.kept.length > 0 ? { kept_previous: relay.kept } : {},
		source: relay.source,
		recorded_at: deps.now().toISOString()
	};
	writeJson(setupFiles(project).goal, goal);
	return {
		goal,
		kept: relay.kept
	};
}
/**
* Ask for the project's default goal and record it. Returns null when the
* person cancels. Only called with a person at the terminal.
*/
async function recordSetupGoal(deps, project, setup) {
	heading(deps.human, "Project setup: the default goal", ["You lead; your words are recorded exactly as typed."]);
	const channel = setup.goal?.project.channel ?? await deps.human.ask("Which channel is this project for?");
	const language = setup.goal?.project.language ?? await deps.human.ask("Which language does it publish in?");
	if (channel.trim() === "" || language.trim() === "") throw notReady("setup_incomplete", "Channel and language are required. Nothing was recorded.");
	const { answers } = await askAnswers(deps.human, goalFallbacks(null, setup.goal?.answers ?? null));
	await confirm(deps.human, [
		`channel: ${channel}`,
		`language: ${language}`,
		...goalSummary(answers)
	], "setup_declined");
	const goal = {
		schema: "bungo-setup-goal/v1",
		project: {
			channel,
			language
		},
		answers,
		source: HUMAN_SOURCE,
		recorded_at: deps.now().toISOString()
	};
	writeJson(setupFiles(project).goal, goal);
	return goal;
}
/**
* `bungo approve`: record a person's decision for the human gate that is
* pending now. The words are typed at a terminal, or relayed word for word by
* the agent the person talks to. Either way the approval is bound to the seal
* of the stage as it stands now, and a later change to the stage undoes it.
*/
async function cmdApprove(deps, projectDir, storyId, gate, options = {}) {
	const project = openProject(projectDir ?? deps.cwd);
	const relay = relayed(deps, options, "Recording an approval", `bungo approve --story ${storyId} --gate ${gate} ${RELAY_HINT}`);
	if (!relay) requirePerson(deps.human, deps.env, "Recording an approval", `bungo approve --story ${storyId} --gate ${gate} ${RELAY_HINT}`);
	const ctx = loadContext(project, storyId);
	const step = ctx.evaluator.derive().step;
	if (step.kind !== "human" || step.record !== "approval" || step.gate !== gate) throw notNext(step, `Gate "${gate}"`);
	let verbatim;
	let source = HUMAN_SOURCE;
	if (relay) {
		verbatim = relay.words;
		source = relayedSource(relay.from, relay.words);
	} else {
		for (const role of stageDef(step.stage).roles) {
			if (role.kind !== "synthesis") continue;
			const adoption = ctx.evaluator.validAdoption(step.stage, role.id);
			const file = adoption ? path.join(project.root, ...adoption.evidence.split("/"), "candidate", role.required[0] ?? "") : null;
			if (file && exists(file)) {
				const doc = readJson(file);
				heading(deps.human, `Gate ${gate}, story ${storyId}`, ["Recommended (you only need to confirm or say what to change):"]);
				for (const item of doc.items ?? []) {
					deps.human.say(`- ${item.question ?? ""}\n    default: ${item.default?.text ?? ""}\n    why: ${item.default?.rationale ?? ""}`);
					for (const alternative of item.alternatives ?? []) deps.human.say(`    or: ${alternative.text ?? ""}`);
				}
			}
		}
		verbatim = await deps.human.ask(step.questions.join("\n"));
		if (verbatim.trim() === "") throw notReady("approval_empty", "No answer was typed. Nothing was recorded.");
		await confirm(deps.human, [`gate "${gate}" of story ${storyId} passes, in your words: "${brief(verbatim, 200)}"`], "approval_declined");
	}
	const record = {
		type: "approval",
		id: `approval-${gate}-${deps.randomHex(8)}`,
		stage: step.stage,
		gate,
		verbatim,
		bound_sha256: ctx.evaluator.seal(step.stage),
		source,
		recorded_at: deps.now().toISOString()
	};
	const next = appendRecords(project, storyId, ctx.story.revision, [record]);
	return {
		exit: 0,
		data: {
			story: storyId,
			approval: record,
			revision: next.revision
		},
		text: recorded([relay ? `the person's approval of gate "${gate}" of story ${storyId} (${record.id}, revision ${next.revision}), ${sourceText(source)}: "${brief(verbatim, 200)}"` : `${record.id} for story ${storyId} (revision ${next.revision})`], [`bungo next --story ${storyId}`])
	};
}
function flagLines(flags, waivers = []) {
	const kept = new Map(waivers.map((w) => [w.sentence_sha256, w.source]));
	return flags.map((f) => {
		const source = kept.get(f.sentence_sha256);
		const decided = f.resolved ? `  (stays, by decision${source !== void 0 ? `, ${sourceText(source)}` : ""})` : "";
		return `  ${f.sentence_sha256.slice(0, 12)}  ${f.file}:${f.line}  [${f.matched.join(", ")}]${decided}\n      ${f.sentence}`;
	});
}
/**
* Refuse a skill id that is not registered in skill-sources.json, naming the
* registered ids closest to it. Otherwise a typo would be linted as an empty
* skill and reported as clean.
*/
function requireRegistered(project, skill) {
	const sources = sourcesOrNull(project);
	if (sources?.skills[skill] !== void 0) return;
	const ids = Object.keys(sources?.skills ?? {});
	const close = closestIds(skill, ids);
	throw configError("unknown_skill", sources === null ? `Skill "${skill}" is not registered: ${RULES_DIR}/skill-sources.json does not exist.` : `Skill "${skill}" is not registered in ${RULES_DIR}/skill-sources.json.${close.length > 0 ? ` Did you mean ${close.map((id) => `"${id}"`).join(" or ")}?` : ids.length > 0 ? ` Registered: ${ids.join(", ")}.` : " No skill is registered."}`, {
		skill,
		suggestions: close
	});
}
function contradictionLines(flags) {
	return flags.map((f) => `  ${f.id.slice(0, 12)}  voice: ${f.voice_sentence}\n      ${f.other_skill}: ${f.other_sentence}\n      problem: ${f.problem}\n      the reviewer suggests: ${f.recommendation}`);
}
/** A line for each decision a person revised: which one is current, and what it superseded (D-25). */
function revisionLines(decisions) {
	return decisions.filter((d) => d.state === "current" && d.supersedes !== void 0).map((d) => {
		const before = decisions.filter((e) => e.flag_id === d.flag_id && e.state === "superseded");
		return `  revised decision of ${d.flag_id.slice(0, 12)}: ${d.id.slice(0, 12)} is current (supersedes ${d.supersedes.slice(0, 12)}; ${before.length} earlier on record as superseded): "${brief(d.verbatim, 200)}"`;
	});
}
function proposalLines(proposals) {
	return proposals.map((p) => `${p.count} confirmed voice-log entries point the same way ("${p.direction}"). Consider updating the voice; then run \`bungo lock\` and \`bungo setup voice\`. Confirming the voice as it is also answers this.`);
}
/** The latest setup run of a task whose candidate is held and not yet taken up by a person. */
function latestHeld(project, task) {
	const held = listSetupRuns(project, task).filter((r) => r.state === "held" && r.tree_sha256 !== void 0);
	return held[held.length - 1] ?? null;
}
/** Read a held setup candidate from host-owned storage, refusing one that changed since it was frozen. */
function frozenDoc(project, run) {
	const frozen = frozenDir(project, run.run_id);
	if (candidateDigest(scanDir(frozen)) !== run.tree_sha256) throw conflict("frozen_changed", `The frozen candidate of run ${run.run_id} no longer matches its recorded digest. It will not be used.`);
	return readCandidateJson(frozen, setupTaskDef(run.task).required[0] ?? "");
}
/** The setup task that reviews another setup task's candidate. */
function reviewTaskOf(task) {
	const reviewer = SETUP_MODEL.find((t) => t.kind === "review" && t.reviews.includes(task));
	if (!reviewer) throw configError("invalid_setup_model", `No setup task reviews "${task}".`);
	return reviewer.id;
}
/**
* The latest independent review of exactly this held proposal: a different
* run, a different role, naming this attempt and these bytes. Null when none.
*/
function samplesReview(project, samples) {
	const reviews = [];
	for (const run of listSetupRuns(project, reviewTaskOf(samples.task))) {
		if (run.state !== "held" && run.state !== "adopted" || run.tree_sha256 === void 0) continue;
		const targets = run.review_targets.map(({ run_id: _ignored, ...rest }) => rest);
		const doc = frozenDoc(project, run);
		if (validateReview(doc, targets).length > 0) continue;
		const review = doc;
		reviews.push({
			run_id: run.run_id,
			role: run.role,
			targets,
			verdict: review.verdict,
			findings: review.findings
		});
	}
	return independentReview({
		run_id: samples.run_id,
		role: samples.role,
		attempt_id: attemptId(samples),
		tree_sha256: samples.tree_sha256
	}, reviews);
}
/** The voice and the skills a voice-check run compared it with, read from disk; null when they changed since. */
function voiceCheckTexts(project, run) {
	const voice = run.context.voice;
	const checked = run.context.checked ?? [];
	const lock = loadLock(project);
	if (!voice || !lock) return null;
	const all = [{
		id: voice.skill,
		tree_sha256: voice.tree_sha256
	}, ...checked];
	if (all.some((s) => lock.skills[s.id]?.tree_sha256 !== s.tree_sha256)) return null;
	const sources = loadSources(project);
	const ids = all.map((s) => s.id);
	if (verifyLock(lock, observeSkills(project, sources, ids), ids).length > 0) return null;
	return {
		voice: skillText(project, sources, {
			id: voice.skill,
			tree_sha256: voice.tree_sha256
		}),
		others: checked.map((s) => skillText(project, sources, s))
	};
}
function setupCollectSpec(project, loaded) {
	const task = setupTaskDef(loaded.task);
	const main = task.required[0] ?? "";
	return {
		required: task.required,
		optional: task.optional,
		contract: (candidateDir) => {
			const doc = readCandidateJson(candidateDir, main);
			switch (loaded.task) {
				case "samples": return validateSamples(doc);
				case "standard": return validateStandardProposal(doc);
				case "samples-review":
				case "standard-review":
				case "principles-review": return validateReview(doc, loaded.review_targets.map(({ run_id: _ignored, ...rest }) => rest));
				case "voice-log": return validateVoiceLogProposal(doc, loaded.context.refs ?? []);
				case "principles": {
					const skills = principleTexts(project, loaded);
					return skills ? validatePrinciplesProposal(doc, {
						skills,
						entryIds: loaded.context.entries ?? [],
						points: loaded.context.points ?? []
					}) : ["a principle skill changed since this proposal was dispatched; run `bungo setup assist principles` again"];
				}
				case "voice-check": {
					const expected = voiceCheckTexts(project, loaded);
					return expected ? validateVoiceCheck(doc, {
						...expected,
						sentences: scopedSentences(expected.voice.texts)
					}) : ["the voice or a skill it was compared with changed since this check was dispatched; run the check again"];
				}
			}
		},
		environment: () => [],
		held: (run, frozen, at) => {
			switch (run.task) {
				case "samples": return {
					run,
					lines: ["The sample lines are held. They are not shown to anyone until an independent review passes.", "Next: bungo setup assist samples-review"],
					data: {}
				};
				case "standard": return {
					run,
					lines: ["The proposed scoring standards are held. They are not shown to anyone until an independent review passes.", "Next: bungo setup assist standard-review"],
					data: {}
				};
				case "principles": return {
					run,
					lines: ["The proposed principle edits are held. They are not shown to anyone until an independent review passes.", "Next: bungo setup assist principles-review"],
					data: {}
				};
				case "samples-review":
				case "standard-review":
				case "principles-review": {
					const review = readCandidateJson(frozen, main);
					const words = run.task === "samples-review" ? {
						what: "the sample lines",
						choose: "choose",
						again: "samples (a new set)"
					} : run.task === "principles-review" ? {
						what: "the proposed principle edits",
						choose: "principles",
						again: "principles (a new proposal; it is given these findings)"
					} : {
						what: "the proposed scoring standards",
						choose: "standard",
						again: "standard (a new proposal; it is given these findings)"
					};
					return {
						run,
						lines: review.verdict === "pass" ? [`The independent review of ${words.what} passed.`, `Next, the person decides: bungo setup ${words.choose} (at a terminal; without one it prints what to show them and the relayed form)`] : [
							`The independent review of ${words.what} failed; they will not be shown:`,
							...review.findings.map((f) => `  - ${f.target ?? ""}: ${f.problem ?? ""}`),
							`Next: bungo setup assist ${words.again}`
						],
						data: { verdict: review.verdict }
					};
				}
				case "voice-log": return {
					run,
					lines: ["The proposed voice-log entries are held. Nothing is recorded until a person confirms each one.", "Next, the person decides: bungo setup log (at a terminal; without one it prints what to show them and the relayed form)"],
					data: {}
				};
				case "voice-check": {
					const voice = run.context.voice;
					const setup = loadSetup(project);
					const sources = loadSources(project);
					const previous = setup.voiceCheck?.voice.skill === voice.skill ? contradictionStatus(project, sources, setup) : [];
					const texts = voiceCheckTexts(project, run);
					const fresh = flagsFromCheck(readCandidateJson(frozen, main), voice.skill, texts ? {
						voice: texts.voice.texts,
						others: Object.fromEntries(texts.others.map((o) => [o.id, o.texts]))
					} : void 0);
					const record = {
						schema: "bungo-voice-check-record/v1",
						voice,
						checked: run.context.checked ?? [],
						run_id: run.run_id,
						attempt_id: attemptId(run),
						recorded_at: at,
						flags: mergeFlags(previous, fresh)
					};
					const raised = fresh.filter((f) => !previous.some((p) => p.id === f.id)).length;
					writeJson(setupFiles(project).voiceCheck, record);
					const recorded = saveRun(project, run, "adopted", `${record.flags.length} flag(s) recorded in ${SETUP_REL}/voice-check.json`, at);
					const open = openContradictions(contradictionStatus(project, sources, {
						...setup,
						voiceCheck: record
					}));
					return {
						run: recorded,
						lines: [
							`Recorded the voice check: ${record.flags.length} contradiction(s) on record, ${open.length} undecided. This run raised ${fresh.length}; ${record.flags.length - previous.filter((p) => p.live).length} of them were not on record before.`,
							...contradictionLines(open),
							...open.length > 0 ? ["A person decides each: bungo setup decide --flag <id prefix>. Undecided contradictions hold up the staged copy stage; `bungo draft` only warns about them."] : []
						],
						data: {
							flags: record.flags,
							unresolved: open.length,
							raised
						}
					};
				}
			}
		},
		alreadyHeld: "Next: bungo setup status"
	};
}
function lockedSkill(lock, id) {
	const item = lock.skills[id];
	return {
		id,
		axis: item.axis,
		why: "selected",
		entry: item.entry,
		path: `packet/skills/${item.source.root}/${item.source.path}`,
		skill_sha256: item.skill_sha256,
		tree_sha256: item.tree_sha256
	};
}
/** One confirmed point of a reaction, as a principles proposal and its review are given it. */
function pointView(entry) {
	return {
		id: entry.id,
		kind: entry.kind,
		says: entry.direction,
		words: entry.words,
		...entry.anchor ? { anchor: entry.anchor } : {},
		story: entry.origin.story ?? null,
		round: entry.origin.round ?? null,
		reaction: entry.origin.reaction ?? null
	};
}
/** The principle skills a proposal was given, read from disk; null when one changed since. */
function principleTexts(project, run) {
	const given = run.context.principles ?? [];
	const lock = loadLock(project);
	const sources = sourcesOrNull(project);
	if (!lock || !sources) return null;
	if (given.some((s) => lock.skills[s.id]?.tree_sha256 !== s.tree_sha256)) return null;
	const ids = given.map((s) => s.id);
	if (verifyLock(lock, observeSkills(project, sources, ids), ids).length > 0) return null;
	return given.map((s) => skillText(project, sources, s));
}
/**
* Earlier proposals of a setup task that an independent review did not pass,
* each with what it proposed and what the reviewer found. The next proposal
* is given these, so it does not repeat them.
*/
function earlierFailed(project, task) {
	const out = [];
	for (const run of listSetupRuns(project, task)) {
		if (run.state !== "held" && run.state !== "adopted" || run.tree_sha256 === void 0) continue;
		const frozen = frozenDir(project, run.run_id);
		if (candidateDigest(scanDir(frozen)) !== run.tree_sha256) continue;
		const review = samplesReview(project, run);
		if (!review || review.verdict !== "fail") continue;
		out.push({
			run_id: run.run_id,
			round: run.round,
			proposal: readCandidateJson(frozen, setupTaskDef(task).required[0] ?? ""),
			findings: review.findings
		});
	}
	return out;
}
/**
* `bungo setup assist <task>`: dispatch one setup task to an agent. The
* agent's candidate is a proposal. It becomes part of the project only
* through the person: `setup choose`, `setup log`, `setup decide`.
*/
async function setupAssist(deps, project, setup, options) {
	const taskArg = options.task;
	if (taskArg === void 0 || !isSetupTask(taskArg)) throw configError("unknown_setup_task", `setup assist needs a task: ${SETUP_TASKS.join(", ")}.`);
	const modelProblems = setupModelProblems(SETUP_MODEL);
	if (modelProblems.length > 0) throw configError("invalid_setup_model", modelProblems.join("; "), modelProblems);
	const dryRun = options.dryRun === true;
	if (!dryRun) requireHost(deps.env, "Dispatching setup work");
	const task = setupTaskDef(taskArg);
	const shared = loadSharedLayer(project);
	const chosen = setupRouteChoice(shared, task.role);
	const fallbackKey = SETUP_ROUTE_FALLBACK[task.role];
	const sharedFile = `${RULES_DIR}/layers/shared.json`;
	if (!chosen) {
		const key = `${SETUP_SCOPE}.${task.role}`;
		throw configError("no_route", [
			`No agent route is configured for the ${task.role} of setup task ${task.id}. It is looked up in the shared layer, ${sharedFile} ("routing"), as "${key}", then "${task.role}"${fallbackKey !== void 0 ? `, then "${fallbackKey}"` : ""}, and none of them is set.`,
			`Add "${key}" to "routing" in ${sharedFile}, for example:`,
			`  "routing": { "${key}": {"kind":"<agent cli>","model":"<model>","effort":"<effort>"} }`,
			"bungo does not pick a model."
		].join("\n"), {
			key,
			file: sharedFile,
			looked_up: [
				key,
				task.role,
				...fallbackKey !== void 0 ? [fallbackKey] : []
			]
		});
	}
	const route = chosen.route;
	const adapter = adapterFor(route.kind);
	const earlier = listSetupRuns(project, task.id);
	const flying = earlier.find((r) => IN_FLIGHT.includes(r.state));
	if (flying) throw notReady("setup_run_in_flight", `Setup run ${flying.run_id} (${task.id}) is ${flying.state}. Pick it up first: bungo collect --run ${flying.run_id}`, { run_id: flying.run_id });
	const inputs = [];
	const texts = [];
	const copies = [];
	const context = {};
	let skills = [];
	let goal = null;
	let reviewTargets = [];
	let lock = null;
	let sources = null;
	let genre;
	let scope;
	let earlierInput;
	const assistWarnings = [];
	if (chosen.key === fallbackKey) assistWarnings.push(`"${SETUP_SCOPE}.${task.role}" is not routed in ${sharedFile}, so the ${task.role} of setup work uses the copy stage's route "${chosen.key}" (${chosen.route.kind} ${chosen.route.model}). Add "${SETUP_SCOPE}.${task.role}" there to route it on its own.`);
	const addText = (name, to, value) => {
		const text = `${JSON.stringify(value, null, 2)}\n`;
		texts.push({
			to,
			text
		});
		inputs.push({
			name,
			path: to,
			sha256: sha256(text)
		});
	};
	/** Proposals of this task that failed their review, with the findings, for the next one to answer. */
	const addEarlier = (id) => {
		const failed = earlierFailed(project, id);
		if (failed.length === 0) return;
		addText("earlier-proposals", "packet/inputs/earlier-proposals.json", {
			schema: "bungo-earlier-proposals/v1",
			proposals: failed
		});
		earlierInput = {
			input: "earlier-proposals",
			failed: failed.length
		};
	};
	/** The principle and style skills a piece is written with, as they are locked; they travel in the packet. */
	const addPrinciples = (layers) => {
		const locked = loadLock(project);
		const ids = composeRules(layers, "copy", "writer", lockedInfo(locked)).skills.filter((skill) => skill.axis !== "route").map((skill) => skill.id);
		if (ids.length === 0) return;
		if (!locked || !exists(project.sourcesFile)) {
			assistWarnings.push("The principle skills could not be handed over: there is no skills lock yet. Run `bungo lock` so a proposal can be made from them.");
			return;
		}
		const from = loadSources(project);
		if (ids.some((id) => !locked.skills[id]) || verifyLock(locked, observeSkills(project, from, ids), ids).length > 0) {
			assistWarnings.push("The principle skills could not be handed over: they differ from the lock. Review and run `bungo lock`.");
			return;
		}
		lock = locked;
		sources = from;
		skills = ids.map((id) => lockedSkill(locked, id));
	};
	switch (task.id) {
		case "samples":
			if (!setup.goal) throw notReady("setup_goal_missing", "Sample lines are written for the project's audience. Run `bungo setup goal` first.");
			goal = {
				id: SETUP_DEFAULT_GOAL,
				answers: setup.goal.answers,
				recorded_at: setup.goal.recorded_at
			};
			break;
		case "standard": {
			const from = standardGoal(project, setup, options.story);
			goal = {
				id: from.id,
				answers: from.answers,
				recorded_at: from.recorded_at
			};
			context.goal = from;
			const layers = options.story !== void 0 ? loadLayers(project, loadStory(project, options.story)) : [shared];
			genre = packetGenre(resolveGenre(layers));
			addPrinciples(layers);
			addEarlier("standard");
			break;
		}
		case "principles": {
			const updates = loadPrinciplesUpdates(project);
			const reactions = reactionsSinceUpdate(setup.voiceLog, updates);
			const points = pointsSinceUpdate(setup.voiceLog, updates);
			if (reactions.length === 0 && points.length === 0) throw notReady("no_reactions", "No reaction is in the voice log since the last principles update. Reactions are recorded by `bungo feel`.");
			lock = loadLock(project);
			if (!lock) throw conflict("no_lock", `${RULES_DIR}/skills-lock.json does not exist. Run \`bungo lock\` and review it first.`);
			const locked = lock;
			const ids = Object.entries(lockedInfo(lock)).filter(([, info]) => info.axis === "principles").map(([id]) => id).sort();
			if (ids.length === 0) throw notReady("no_principles", "No skill is locked on the principles axis, so there is nothing an edit could be proposed for.");
			sources = loadSources(project);
			const drift = verifyLock(lock, observeSkills(project, sources, ids), ids);
			if (drift.length > 0) throw conflict("lock_drift", `Skills differ from the lock. Review and run \`bungo lock\` first.\n${drift.map((d) => `  ${d.id}: ${d.kind} — ${d.detail}`).join("\n")}`, drift);
			skills = ids.map((id) => lockedSkill(locked, id));
			addText("voice-log", "packet/inputs/voice-log.json", {
				schema: "bungo-voice-log-reactions/v1",
				note: "Each entry is what the person typed after reading a round of drafts, unedited, and the direction they chose.",
				entries: reactions.map((e) => ({
					id: e.id,
					words: e.words,
					direction: e.direction,
					story: e.origin.story ?? null,
					round: e.origin.round ?? null,
					recorded_at: e.recorded_at
				})),
				points: points.map(pointView)
			});
			context.entries = [...reactions, ...points].map((e) => e.id);
			context.points = points.map((e) => ({
				id: e.id,
				kind: e.kind,
				reaction: e.origin.reaction ?? e.id
			}));
			context.principles = ids.map((id) => ({
				id,
				tree_sha256: locked.skills[id].tree_sha256
			}));
			genre = packetGenre(resolveGenre([shared]));
			addEarlier("principles");
			break;
		}
		case "samples-review":
		case "standard-review":
		case "principles-review": {
			const words = task.id === "samples-review" ? {
				code: "samples",
				what: "sample lines",
				make: "samples",
				choose: "choose"
			} : task.id === "principles-review" ? {
				code: "principles",
				what: "proposed principle edits",
				make: "principles",
				choose: "principles"
			} : {
				code: "standard",
				what: "proposed scoring standards",
				make: "standard",
				choose: "standard"
			};
			const samples = latestHeld(project, task.reviews[0]);
			if (!samples) throw notReady(`${words.code}_missing`, `There are no collected ${words.what} to review. Run \`bungo setup assist ${words.make}\` and collect it first.`);
			const reviewed = samplesReview(project, samples);
			if (reviewed) throw notReady(`${words.code}_already_reviewed`, reviewed.verdict === "pass" ? `These ${words.what} already passed their independent review. A person can choose: \`bungo setup ${words.choose}\`.` : `These ${words.what} failed their independent review. Run \`bungo setup assist ${words.make}\` for a new set.`);
			if (samples.context.goal) {
				const from = samples.context.goal;
				goal = {
					id: from.id,
					answers: from.answers,
					recorded_at: from.recorded_at
				};
				context.goal = from;
			}
			if (task.id === "standard-review") {
				const layers = samples.context.goal?.story !== void 0 ? loadLayers(project, loadStory(project, samples.context.goal.story)) : [shared];
				genre = packetGenre(resolveGenre(layers));
				addPrinciples(layers);
			}
			if (task.id === "principles-review") {
				const given = samples.context.principles ?? [];
				const locked = loadLock(project);
				const from = sourcesOrNull(project);
				const ids = given.map((s) => s.id);
				if (!locked || !from || given.some((s) => locked.skills[s.id]?.tree_sha256 !== s.tree_sha256) || verifyLock(locked, observeSkills(project, from, ids), ids).length > 0) throw conflict("principles_changed", "A principle skill changed since these edits were proposed. Run `bungo setup assist principles` for a new proposal.");
				lock = locked;
				sources = from;
				skills = ids.map((id) => lockedSkill(locked, id));
				const handed = new Set(samples.context.entries ?? []);
				addText("voice-log", "packet/inputs/voice-log.json", {
					schema: "bungo-voice-log-reactions/v1",
					note: "Each entry is what the person typed after reading a round of drafts, unedited, and the direction they chose.",
					entries: setup.voiceLog.filter((e) => handed.has(e.id) && !isAccumulating(e.kind)).map((e) => ({
						id: e.id,
						words: e.words,
						direction: e.direction
					})),
					points: setup.voiceLog.filter((e) => handed.has(e.id) && isAccumulating(e.kind)).map(pointView)
				});
			}
			frozenDoc(project, samples);
			const frozen = frozenDir(project, samples.run_id);
			for (const entry of scanDir(frozen)) {
				if (entry.type !== "file" || entry.path === "result.json") continue;
				const to = `packet/inputs/${words.make}/${entry.path}`;
				copies.push({
					from: path.join(frozen, ...entry.path.split("/")),
					to
				});
				inputs.push({
					name: `${words.make}/${entry.path}`,
					path: to,
					sha256: entry.sha256
				});
			}
			reviewTargets = [{
				role: samples.role,
				attempt_id: attemptId(samples),
				tree_sha256: samples.tree_sha256,
				run_id: samples.run_id
			}];
			break;
		}
		case "voice-check": {
			const voiceSkill = options.skill ?? setup.voice?.skill;
			if (voiceSkill === void 0) throw configError("skill_required", "setup assist voice-check needs --skill <id> before a voice is confirmed.");
			lock = loadLock(project);
			const entry = lock?.skills[voiceSkill];
			if (!lock || !entry) throw conflict("voice_not_locked", `Skill "${voiceSkill}" has no lock entry. Run \`bungo lock\` first.`);
			if (entry.axis !== "style") throw configError("voice_wrong_axis", `Skill "${voiceSkill}" is on the "${entry.axis}" axis; a voice belongs on "style".`);
			const checked = skillsToCheck(lockedInfo(lock), voiceSkill);
			if (checked.length === 0) throw notReady("nothing_to_check", "No principles or route skills are locked, so there is nothing to compare the voice with.");
			sources = loadSources(project);
			const ids = [voiceSkill, ...checked.map((s) => s.id)];
			const drift = verifyLock(lock, observeSkills(project, sources, ids), ids);
			if (drift.length > 0) throw conflict("lock_drift", `Skills differ from the lock. Review and run \`bungo lock\` first.\n${drift.map((d) => `  ${d.id}: ${d.kind} — ${d.detail}`).join("\n")}`, drift);
			const locked = lock;
			skills = ids.map((id) => lockedSkill(locked, id));
			context.voice = {
				skill: voiceSkill,
				tree_sha256: entry.tree_sha256
			};
			context.checked = checked;
			const known = setup.voiceCheck?.voice.skill === voiceSkill ? contradictionStatus(project, sources, setup) : [];
			const laid = voiceCheckScope(skillText(project, sources, {
				id: voiceSkill,
				tree_sha256: entry.tree_sha256
			}), checked, known);
			addText("voice-check-scope", "packet/inputs/voice-check-scope.json", laid);
			scope = {
				input: "voice-check-scope",
				sentences: laid.sentences.length,
				skills: laid.skills.length,
				known: laid.known.length
			};
			break;
		}
		case "voice-log": {
			const logged = new Set(setup.voiceLog.map((e) => e.origin.ref));
			const words = personWords(project, setup).filter((w) => !logged.has(w.ref));
			if (words.length === 0) throw notReady("no_words", "Nothing a person said is on record that is not in the voice log already.");
			addText("person-words", "packet/inputs/person-words.json", {
				schema: "bungo-person-words/v1",
				existing_directions: [...new Set(setup.voiceLog.map((e) => e.direction))],
				words
			});
			context.refs = words.map((w) => w.ref);
			break;
		}
	}
	const now = deps.now().toISOString();
	const round = earlier.filter((r) => r.state === "held" || r.state === "adopted").length + 1;
	const attempt = earlier.filter((r) => r.round === round && (r.state === "failed" || r.state === "invalid")).length + 1;
	const runId = `${now.slice(0, 10).replaceAll("-", "")}-${SETUP_SCOPE}-${task.id}-${deps.randomHex(8)}`;
	const nonce = deps.randomHex(32);
	const candidateDir = candidateRel(round, attempt);
	const { packet, package_sha256 } = buildSetupPacket({
		runId,
		round,
		attempt,
		nonce,
		task,
		route,
		hardRules: shared.hard_rules ?? [],
		skills,
		goal,
		inputs,
		reviewTargets: reviewTargets.map(({ run_id: _ignored, ...rest }) => rest),
		candidateDir,
		...genre !== void 0 ? { genre } : {},
		...scope ? { scope } : {},
		...earlierInput ? { earlier: earlierInput } : {}
	});
	const identity = {
		run_id: runId,
		round,
		attempt
	};
	const prompt = renderPrompt(packet, task.shape);
	const argv = adapter.buildArgv({
		model: route.model,
		effort: route.effort,
		permissionMode: resolvePermissionMode(route.permission_mode),
		permissions: {
			sandbox: "agent-default",
			network: task.role === "researcher"
		},
		firstMessage: firstMessageFor(identity),
		cwd: runDirOf(project, runId)
	});
	const what = `${task.role} for setup task ${task.id}`;
	if (dryRun) return {
		exit: 0,
		data: {
			dry_run: true,
			packet,
			package_sha256,
			argv,
			route_key: chosen.key
		},
		text: [
			"Dry run: nothing was written and hc was not contacted.",
			`Would dispatch ${what} as ${attemptId(identity)}.`,
			`argv: ${JSON.stringify(argv)}`,
			...assistWarnings.map((w) => `Warning: ${w}`)
		]
	};
	const warnings = [...assistWarnings];
	const { runDir, discoverable, candidateBind } = prepareRunDir(deps, project, adapter, {
		runId,
		candidateDir,
		packet,
		prompt,
		texts,
		copies,
		skills,
		lock,
		sources
	}, warnings);
	const run = {
		schema: "bungo-setup-run/v1",
		run_id: runId,
		task: task.id,
		role: task.role,
		round,
		attempt,
		nonce,
		package_sha256,
		state: "prepared",
		created_at: now,
		updated_at: now,
		run_dir: runDir,
		candidate_dir: candidateDir,
		route: packet.route,
		argv,
		terminal: {
			name: terminalName(`setup-${task.id}`, runId, round, attempt),
			labels: {
				...hcConfig(project).labels,
				bungo_run: runId,
				bungo_attempt: attemptId(identity),
				bungo_stage: SETUP_SCOPE,
				bungo_task: task.id,
				bungo_role: task.role
			}
		},
		skills,
		inputs: packet.inputs,
		review_targets: reviewTargets,
		discoverable,
		candidate_bind: candidateBind,
		context,
		warnings,
		history: [{
			at: now,
			state: "prepared",
			note: "intent saved before contacting hc"
		}]
	};
	writeJson(stateFile(project, runId), run);
	const started = await startTerminal(deps, project, run);
	return dispatchResult(deps, started, what, started.warnings);
}
/**
* The goal a scoring standard is proposed for: the confirmed goal of one
* piece when a story is named, else the project's default goal. Either way
* it is something a person typed at a terminal.
*/
function standardGoal(project, setup, storyId) {
	if (storyId !== void 0) {
		const goals = loadStory(project, storyId).records.filter((r) => r.type === "goal" && fromPerson(r.source));
		const goal = goals[goals.length - 1];
		if (!goal) throw notReady("goal_missing", `Story "${storyId}" has no confirmed goal. A person records it with \`bungo goal --story ${storyId}\`.`);
		return {
			id: goal.id,
			answers: goal.answers,
			recorded_at: goal.recorded_at,
			story: storyId
		};
	}
	if (!setup.goal) throw notReady("goal_missing", "A scoring standard is proposed from who the copy is for and what it should do, in the person's words. Record the project's default goal with `bungo setup goal`, or record one piece's goal with `bungo goal --story <id>` and pass `--story <id>` here.");
	return {
		id: SETUP_DEFAULT_GOAL,
		answers: setup.goal.answers,
		recorded_at: setup.goal.recorded_at
	};
}
/** A principle edit as a relayed pick names it: what it does, in which skill, and the passage. */
function principleEditText(edit) {
	if (edit.change === "add") return `add to ${edit.skill}: ${edit.text ?? ""}`;
	if (edit.change === "remove") return `remove from ${edit.skill}: ${edit.find ?? ""}`;
	return `replace in ${edit.skill}: ${edit.find ?? ""} -> ${edit.text ?? ""}`;
}
function barLine(bar) {
	return `     - ${bar.id} [${bar.kind}] ${bar.description}\n       passes when: ${bar.pass}${bar.evidence_source !== void 0 ? `\n       evidence from: ${bar.evidence_source}` : ""}`;
}
/** The relayed forms of the setup steps that decide several items at once. */
const CHOOSE_RELAY = `bungo setup choose --relayed-from "<where they said it>" --pick-text "<the line's text>"... --verbatim "<their exact words>"   (--pick-none when they pick no line; a pair not named is set aside)`;
const STANDARD_RELAY = `bungo setup standard --relayed-from "<where they said it>" --pick-text "<the standard's title>" [--keep-text "<bar text>"]... [--drop-text "<bar text>"]... [--edit-text "<bar text>=<their pass criterion>"]... --verbatim "<their exact words>"   (--pick-none when they choose none; every bar of the standard is named once)`;
const PRINCIPLES_RELAY = `bungo setup principles --relayed-from "<where they said it>" --keep-text "<the edit's text>"... --verbatim "<their exact words>"   (--no-entries when they confirm none; an edit not named is not made)`;
const LOG_RELAY = `bungo setup log --relayed-from "<where they said it>" [--keep-text "<the entry's text>"]... [--edit-text "<the entry's text>=<the direction in their words>"]... --verbatim "<their exact words>"   (--no-entries when they keep none; an entry not named is not filed)`;
/** How a relayed pick names an item, said wherever items are listed for one. */
const BY_TEXT = "Relay each item the person picks by its text, word for word as it is shown after its number, up to the first line marked with a dot (with --json: items[].text). Spacing and line breaks may differ; nothing else may. A number or an id is not taken.";
/**
* One item of a listing: its number, its full text (later lines indented
* under the first), then what goes with it, each line marked with a dot so
* it is not read as part of the text.
*/
function listItem(number, text, context, indent = "") {
	const pad = `${indent}${" ".repeat(number.length + 2)}`;
	const [first = "", ...rest] = text.split("\n");
	return [
		`${indent}${number}) ${first}`,
		...rest.map((line) => `${pad}${line}`),
		...context.map((line) => `${pad}· ${line}`)
	].join("\n");
}
function pickRefusal(code, why, scope, flag, supplied) {
	return configError(code, [
		`${why} ${BY_TEXT} If the person was shown other items, the proposal has changed since: show them these and ask again. What is proposed now:`,
		...scope.listing,
		`The relayed form: ${scope.template}. Nothing was recorded.`
	].join("\n"), {
		flag,
		supplied,
		items: scope.items
	});
}
function noText(scope, flag) {
	return configError("pick_needs_text", `--${flag} needs the ${scope.noun}'s text, word for word as the person was shown it. ${BY_TEXT} The relayed form: ${scope.template}. Nothing was recorded.`);
}
/** The item a relayed pick names by its text. Anything but exactly one item is refused. */
function pickByText(scope, flag, supplied) {
	if (normalizeItemText(supplied) === "") throw noText(scope, flag);
	const match = matchItemText(scope.texts, supplied);
	if (match.kind === "match") return match.index;
	if (match.kind === "ambiguous") throw pickRefusal("pick_ambiguous", `--${flag} "${brief(supplied, 200)}" is the text of ${match.indexes.length} ${scope.plural ?? `${scope.noun}s`} (${match.indexes.map((i) => scope.numbers[i]).join(", ")}), so it does not say which.`, scope, flag, supplied);
	throw pickRefusal("pick_mismatch", `--${flag} "${brief(supplied, 200)}" is not the text of any ${scope.noun} of ${scope.of ?? "the latest reviewed proposal"}.`, scope, flag, supplied);
}
/** An item named by its text together with the person's words for it: "<item text>=<their words>". */
function pickEditByText(scope, flag, supplied, shape) {
	const eq = supplied.indexOf("=");
	if (normalizeItemText(eq === -1 ? supplied : supplied.slice(0, eq)) === "") throw noText(scope, flag);
	const match = matchEditText(scope.texts, supplied);
	if (match.kind === "match") return {
		index: match.index,
		words: match.words
	};
	if (match.kind === "no_words") throw configError("invalid_edit", `--${flag} takes "${shape}": the ${scope.noun}'s text as shown, then "=", then the person's own words. Nothing was recorded.`);
	if (match.kind === "ambiguous") throw pickRefusal("pick_ambiguous", `--${flag} "${brief(supplied, 200)}" names ${match.indexes.length} ${scope.plural ?? `${scope.noun}s`} (${match.indexes.map((i) => scope.numbers[i]).join(", ")}), so it does not say which.`, scope, flag, supplied);
	throw pickRefusal("pick_mismatch", `--${flag} "${brief(supplied, 200)}" does not start with the text of any ${scope.noun} of ${scope.of ?? "the latest reviewed proposal"}, followed by "=".`, scope, flag, supplied);
}
/**
* Where a setup step that decides several items takes its answer from: a
* relay, or the person at the terminal. A decision flag (`decided`) given
* without a relay is refused: it would be a choice with no words of the
* person's behind it. A shell that belongs to a run gets neither.
*/
function setupRelay(deps, options, action, decided, template) {
	const relay = relayed(deps, options, action, template);
	if (relay) return relay;
	if (decided) requireRelay(deps.env, action, void 0, template);
	requireHost(deps.env, action);
	return null;
}
/**
* Refuse a setup step that decides several items when nobody is at the
* terminal and nothing was relayed. The refusal holds what the person decides
* on, each item numbered and with its full text, and the relayed form, so the
* agent that talks to them can show them and pass on their answer.
*/
function requireTerminalOr(deps, action, template, shown, details) {
	if (deps.human.interactive) return;
	throw notReady("needs_person", [`${action} records a person's own choices. Nobody is at a terminal here, so show the person what follows, then pass on their answer word for word, never a summary: ${template}. ${BY_TEXT} Nothing was recorded.`, ...shown].join("\n"), details);
}
/** A relay that says nothing of what the person decided. Nothing is chosen for them. */
function decisionRequired(action, template, shown) {
	return configError("decision_required", [`${action} from relayed words needs what the person decided, each item named by its text with its flag: ${template}. Nothing is chosen for them and nothing is kept by default. Nothing was recorded.`, ...shown].join("\n"));
}
/**
* What the person kept of a list, as it was relayed: `--keep-text <item
* text>`, `--edit-text "<item text>=<their words>"` (kept, with their words)
* or `--no-entries`. Each item is named by its text and matched against the
* listing; items not named are not kept. The map holds the index of each
* kept item and, for an edited one, the person's words.
*/
function relayedSelection(scope, options, edit) {
	const keep = options.keepText ?? [];
	const edits = options.editText ?? [];
	if (options.noEntries === true && (keep.length > 0 || edits.length > 0)) throw configError("invalid_selection", "--no-entries keeps none, so it cannot be given with --keep-text or --edit-text. Nothing was recorded.");
	if (edit === null && edits.length > 0) throw configError("invalid_edit", "--edit-text is not taken here. Nothing was recorded.");
	const chosen = /* @__PURE__ */ new Map();
	for (const item of keep) {
		const at = pickByText(scope, "keep-text", item);
		if (!chosen.has(at)) chosen.set(at, null);
	}
	const edited = /* @__PURE__ */ new Map();
	for (const item of edits) {
		const { index, words } = pickEditByText(scope, "edit-text", item, edit);
		const before = edited.get(index);
		if (before !== void 0 && before !== words) throw configError("invalid_edit", `--edit-text names ${scope.noun} ${scope.numbers[index]} twice, with different words. Nothing was recorded.`);
		edited.set(index, words);
		chosen.set(index, words);
	}
	return chosen;
}
const SETUP_ACTIONS = [
	"status",
	"lint",
	"goal",
	"voice",
	"keep",
	"assist",
	"choose",
	"log",
	"decide",
	"standard",
	"principles"
];
/**
* `bungo setup <action>`: project setup for one channel and one language.
* The person leads. `assist` hands a task to an agent, whose output is a
* proposal; every other writing action records the person's own words,
* typed at a terminal or relayed word for word by the agent they talk to.
*/
async function cmdSetup(deps, projectDir, action, options) {
	const project = openProject(projectDir ?? deps.cwd);
	const setup = loadSetup(project);
	const files = setupFiles(project);
	const at = deps.now().toISOString();
	const voiceSkill = options.skill ?? setup.voice?.skill;
	if (options.skill !== void 0 && [
		"status",
		"lint",
		"voice",
		"keep"
	].includes(action)) requireRegistered(project, options.skill);
	if (action === "status" || action === "lint") {
		const sources = sourcesOrNull(project);
		const lock = loadLock(project);
		const axis = voiceSkill === void 0 ? void 0 : lock !== null ? lock.skills[voiceSkill]?.axis : sources?.skills[voiceSkill]?.axis;
		if (action === "lint" && axis !== void 0 && axis !== "style") {
			const warning = `Skill "${voiceSkill}" is on the "${axis}" axis. setup lint checks a voice (style) skill; no sentences were flagged.`;
			return {
				exit: 0,
				data: {
					warning,
					flags: [],
					unresolved: 0
				},
				text: [warning]
			};
		}
		const flags = sources && voiceSkill !== void 0 ? voiceFlags(project, sources, voiceSkill, setup) : [];
		const open = unresolved(flags);
		const voiceCurrent = setup.voice ? lock?.skills[setup.voice.skill]?.tree_sha256 === setup.voice.confirmed_tree_sha256 : null;
		const contradictions = sources ? contradictionStatus(project, sources, setup) : [];
		const undecided = openContradictions(contradictions);
		const decisions = decisionStates(setup.decisions);
		const checkState = voiceSkill !== void 0 && lock !== null ? voiceCheckState(setup.voiceCheck, lockedInfo(lock), voiceSkill) : null;
		const checkCurrent = checkState === "current";
		const checkWords = {
			current: "current",
			not_needed: "not needed (no principles or route skills are locked)",
			never_run: "never run: the staged copy stage is held up until `bungo setup assist voice-check` has run; `bungo draft` only warns",
			stale: "out of date: the staged copy stage is held up until `bungo setup assist voice-check` has run again; `bungo draft` only warns"
		};
		const proposals = voiceUpdateProposals(setup.voiceLog, setup.voice?.recorded_at ?? null);
		const inFlight = listSetupRuns(project).filter((r) => IN_FLIGHT.includes(r.state));
		const waiting = [];
		for (const run of inFlight) waiting.push(`run ${run.run_id} (${run.task}) is ${run.state}: bungo collect --run ${run.run_id}`);
		const samples = latestHeld(project, "samples");
		if (samples) {
			const review = samplesReview(project, samples);
			waiting.push(review === null ? "sample lines are held and not reviewed yet: bungo setup assist samples-review" : review.verdict === "pass" ? "sample lines passed their independent review; a person chooses: bungo setup choose" : "sample lines failed their independent review: bungo setup assist samples (a new set)");
		}
		if (latestHeld(project, "voice-log")) waiting.push("proposed voice-log entries wait for a person: bungo setup log");
		const standard = loadStandard(project);
		const proposal = latestHeld(project, "standard");
		if (proposal) {
			const review = samplesReview(project, proposal);
			waiting.push(review === null ? "proposed scoring standards are held and not reviewed yet: bungo setup assist standard-review" : review.verdict === "pass" ? "proposed scoring standards passed their independent review; a person chooses: bungo setup standard" : "proposed scoring standards failed their independent review: bungo setup assist standard (a new proposal; it is given the findings)");
		}
		const edits = latestHeld(project, "principles");
		if (edits) {
			const review = samplesReview(project, edits);
			waiting.push(review === null ? "proposed principle edits are held and not reviewed yet: bungo setup assist principles-review" : review.verdict === "pass" ? "proposed principle edits passed their independent review; a person confirms each: bungo setup principles" : "proposed principle edits failed their independent review: bungo setup assist principles (a new proposal; it is given the findings)");
		}
		const updates = loadPrinciplesUpdates(project);
		const compounding = principlesUpdate(reactionsSinceUpdate(setup.voiceLog, updates).length, exists(path.join(project.rules, "layers", "shared.json")) ? compoundingThreshold([loadSharedLayer(project)]) : void 0);
		const when = (iso) => iso !== void 0 ? stamp(iso, deps.timeZone) : "";
		const text = action === "lint" ? [voiceSkill === void 0 ? "No voice skill named; pass --skill <id>." : `Axis lint for ${voiceSkill}: ${flags.length} flagged, ${open.length} unresolved.`, ...flagLines(flags, setup.waivers)] : [
			setup.started ? "Project setup:" : "Project setup has not been run. Copy work is allowed with a warning until it is.",
			`  default goal: ${setup.goal ? `confirmed ${when(setup.goal.recorded_at)} (${setup.goal.project.channel}, ${setup.goal.project.language}), ${sourceText(setup.goal.source)}` : "not confirmed"}`,
			`  voice: ${setup.voice ? `${setup.voice.skill}, ${voiceCurrent ? "confirmed text is current" : "CHANGED since it was confirmed"}, ${sourceText(setup.voice.source)}` : "not confirmed"}`,
			voiceSkill === void 0 ? "  axis lint: not run: no voice skill is confirmed or named (bungo setup lint --skill <id>)" : `  axis lint (${voiceSkill}): ${flags.length} flagged, ${open.length} unresolved`,
			`  voice check: ${checkState === null ? "no voice named yet" : checkWords[checkState]}; ${contradictions.length} contradiction(s) on record, ${undecided.length} undecided`,
			...contradictionLines(undecided),
			...revisionLines(decisions),
			`  voice log: ${setup.voiceLog.length} entr${setup.voiceLog.length === 1 ? "y" : "ies"} on record`,
			`  principles update: ${compounding.due ? `due: ${compounding.reactions} reaction(s) since the last one reach the project's threshold (${compounding.threshold}): bungo setup assist principles` : compounding.threshold !== null ? `not due: ${compounding.reactions} reaction(s) since the last one, due at ${compounding.threshold}` : `${compounding.reactions} reaction(s) since the last one; the project sets no threshold ("compounding" in a rules layer), so bungo only reports the count`}${updates.length > 0 ? `; last confirmed ${when(updates[updates.length - 1]?.recorded_at)}` : ""}`,
			...recurrenceLines(project).map((line) => `  came back?: ${line}`),
			...proposals.length > 0 ? proposalLines(proposals).map((line) => `  voice update: ${line}`) : [`  voice update: none proposed (needs 3 confirmed entries pointing the same way)`],
			`  scoring standard: ${standard ? `"${standard.title}", ${standard.bars.length} bar(s) (${standard.bars.map((b) => b.id).join(", ")}), ${standard.source !== void 0 && fromPerson(standard.source) ? `chosen by a person ${when(standard.recorded_at)}`.trim() + `, ${sourceText(standard.source)}` : "written into the rules dir by hand"}` : "none. `bungo draft` works without one (the reviewer judges from the principles and the goal); the staged copy stage needs one. bungo has no standard of its own: bungo setup assist standard"}`,
			...waiting.map((line) => `  waiting: ${line}`)
		];
		return {
			exit: action === "lint" && open.length > 0 ? 1 : 0,
			data: {
				started: setup.started,
				goal: setup.goal,
				voice: setup.voice,
				voice_current: voiceCurrent,
				flags,
				unresolved: open.length,
				voice_check: setup.voiceCheck ? {
					run_id: setup.voiceCheck.run_id,
					current: checkCurrent
				} : null,
				voice_check_state: checkState,
				contradictions,
				contradictions_unresolved: undecided.length,
				decisions,
				voice_log_entries: setup.voiceLog.length,
				voice_update_proposals: proposals,
				principles_update: compounding,
				standard: standard ? {
					title: standard.title,
					sha256: standardDigest(standard),
					bars: standard.bars,
					chosen_by_person: fromPerson(standard.source)
				} : null,
				waiting
			},
			text
		};
	}
	if (action === "assist") return setupAssist(deps, project, setup, options);
	if (action === "goal") {
		if (setupGoalRelayGiven(options)) {
			const { goal, kept } = relaySetupGoal(deps, project, setup, options);
			return {
				exit: 0,
				data: {
					goal,
					kept_previous: kept
				},
				text: recorded([
					`the project's default goal, ${sourceText(goal.source)}. A piece can still be given its own with \`bungo goal\`.`,
					`channel: "${brief(goal.project.channel)}"`,
					`language: "${brief(goal.project.language)}"`,
					...goalSummary(goal.answers),
					...kept.length > 0 ? [`kept as it was: ${kept.map((k) => SETUP_GOAL_FLAGS[k]).join(", ")}`] : []
				], ["bungo draft --story <id>"])
			};
		}
		requirePerson(deps.human, deps.env, "Recording the project's default goal", SETUP_GOAL_RELAY);
		return {
			exit: 0,
			data: { goal: await recordSetupGoal(deps, project, setup) },
			text: recorded(["the project's default goal. A piece can still be given its own with `bungo goal`."], ["bungo draft --story <id>"])
		};
	}
	if (action === "voice") {
		const relay = relayed(deps, options, "Recording the voice confirmation", `bungo setup voice --skill <id> ${RELAY_HINT}`);
		if (!relay) requirePerson(deps.human, deps.env, "Recording the voice confirmation", `bungo setup voice --skill <id> ${RELAY_HINT}`);
		if (voiceSkill === void 0) throw configError("skill_required", "setup voice needs --skill <id> the first time.");
		const lock = loadLock(project);
		const entry = lock?.skills[voiceSkill];
		if (!entry) throw conflict("voice_not_locked", `Skill "${voiceSkill}" has no lock entry. Run \`bungo lock\` first.`);
		if (entry.axis !== "style") throw configError("voice_wrong_axis", `Skill "${voiceSkill}" is on the "${entry.axis}" axis; a voice belongs on "style".`);
		const sources = loadSources(project);
		const drift = verifyLock(lock, observeSkills(project, sources, [voiceSkill]), [voiceSkill]);
		if (drift.length > 0) throw conflict("lock_drift", `The voice on disk differs from the lock. Run \`bungo lock\` first.`, drift);
		const open = unresolved(voiceFlags(project, sources, voiceSkill, setup));
		if (open.length > 0) throw checkFailed("axis_lint_unresolved", `${open.length} sentence(s) in the voice read like rules. Decide each one first:\n${flagLines(open).join("\n")}`, open);
		const undecided = setup.voiceCheck?.voice.skill === voiceSkill ? openContradictions(contradictionStatus(project, sources, setup)) : [];
		if (undecided.length > 0) throw checkFailed("voice_contradictions_unresolved", `${undecided.length} contradiction(s) between the voice and other skills are undecided. Decide each one first with \`bungo setup decide --flag <id prefix>\`:\n${contradictionLines(undecided).join("\n")}`, undecided);
		let verbatim;
		let source = HUMAN_SOURCE;
		if (relay) {
			verbatim = relay.words;
			source = relayedSource(relay.from, relay.words);
		} else {
			heading(deps.human, `Project setup: the voice "${voiceSkill}"`, ["Your words are recorded exactly as typed."]);
			verbatim = await deps.human.ask(`Is the text of "${voiceSkill}" how you want this project to speak? Answer in your own words.`);
			if (verbatim.trim() === "") throw notReady("voice_declined", "No answer was typed. Nothing was recorded.");
			await confirm(deps.human, [`the voice "${voiceSkill}" is confirmed, in your words: "${brief(verbatim, 200)}"`], "voice_declined");
		}
		const voice = {
			schema: "bungo-setup-voice/v1",
			skill: voiceSkill,
			confirmed_tree_sha256: entry.tree_sha256,
			verbatim,
			source,
			recorded_at: at
		};
		writeJson(files.voice, voice);
		return {
			exit: 0,
			data: { voice },
			text: recorded([`the voice "${voiceSkill}" as confirmed at tree ${entry.tree_sha256.slice(0, 12)}, ${sourceText(source)}${relay ? `: "${brief(verbatim, 200)}"` : ""}`], ["bungo setup assist voice-check   (it compares the voice with the other skills; it never blocks a draft)"])
		};
	}
	if (action === "keep") {
		const relay = relayed(deps, options, "Recording \"this sentence stays\"", `bungo setup keep --sentence <sha256 prefix> ${RELAY_HINT}`);
		if (!relay) requirePerson(deps.human, deps.env, "Recording \"this sentence stays\"", `bungo setup keep --sentence <sha256 prefix> ${RELAY_HINT}`);
		if (voiceSkill === void 0 || options.sentence === void 0) throw configError("sentence_required", "setup keep needs --sentence <sha256 prefix> (and --skill <id> before a voice is confirmed).");
		const hits = unresolved(voiceFlags(project, loadSources(project), voiceSkill, setup)).filter((f) => f.sentence_sha256.startsWith(options.sentence));
		const flag = hits[0];
		if (!flag || hits.some((f) => f.sentence_sha256 !== flag.sentence_sha256)) throw configError("sentence_not_found", `"${options.sentence}" does not name exactly one unresolved flagged sentence. See \`bungo setup lint\`.`);
		let verbatim;
		let source = HUMAN_SOURCE;
		if (relay) {
			verbatim = relay.words;
			source = relayedSource(relay.from, relay.words);
		} else {
			heading(deps.human, "Project setup: this sentence stays", [`Flagged as rule-like (${flag.matched.join(", ")}):\n  ${flag.sentence}`]);
			verbatim = await deps.human.ask("Why does this sentence stay in the voice? Answer in your own words.");
			if (verbatim.trim() === "") throw notReady("keep_empty", "No answer was typed. Nothing was recorded.");
			await confirm(deps.human, [`the sentence stays in the voice, in your words: "${brief(verbatim, 200)}"`], "keep_declined");
		}
		const file = {
			schema: "bungo-axis-waivers/v1",
			waivers: [...setup.waivers, {
				skill: voiceSkill,
				sentence_sha256: flag.sentence_sha256,
				sentence: flag.sentence,
				verbatim,
				source,
				recorded_at: at
			}]
		};
		writeJson(files.waivers, file);
		return {
			exit: 0,
			data: {
				kept: flag,
				source
			},
			text: recorded([relay ? `the sentence "${flag.sentence}" stays and will not be flagged again unless its wording changes, ${sourceText(source)}: "${brief(verbatim, 200)}"` : "this sentence stays. It will not be flagged again unless its wording changes."], ["bungo setup status"])
		};
	}
	if (action === "choose") {
		const what = "Recording which sample lines the person prefers";
		const pickText = options.pickText ?? [];
		const decided = pickText.length > 0 || options.pickNone === true;
		const relay = setupRelay(deps, options, what, decided, CHOOSE_RELAY);
		const samples = latestHeld(project, "samples");
		if (!samples) throw notReady("samples_missing", "No sample lines are waiting. An agent can propose some: `bungo setup assist samples`.");
		const review = samplesReview(project, samples);
		if (!review) throw notReady("samples_not_reviewed", "The sample lines have not passed an independent review, so they are not shown. Run `bungo setup assist samples-review` and collect it first.");
		if (review.verdict !== "pass") throw checkFailed("samples_review_failed", `The sample lines failed their independent review, so they are not shown:\n${review.findings.map((f) => `  - ${f.target ?? ""}: ${f.problem ?? ""}`).join("\n")}\nRun \`bungo setup assist samples\` for a new set.`, review.findings);
		const doc = frozenDoc(project, samples);
		const contract = validateSamples(doc);
		if (contract.length > 0) throw checkFailed("contract", `The sample lines are not valid: ${contract.join("; ")}`);
		const pairs = doc.pairs;
		const intro = `${pairs.length} pair(s) of sample lines, written by an agent and reviewed independently. Both lines of a pair say the same thing; pick the one that sounds more like how you want this project to speak.`;
		const pairLines = pairs.map((pair) => `${pair.id}: ${pair.says}\n  a) ${pair.a.text}   [${pair.a.trait}]\n  b) ${pair.b.text}   [${pair.b.trait}]`);
		const lines = pairs.flatMap((pair) => ["a", "b"].map((side) => ({
			pair,
			side
		})));
		const lineItems = lines.map(({ pair, side }, i) => ({
			number: String(i + 1),
			text: pair[side].text,
			pair: pair.id,
			side,
			trait: pair[side].trait
		}));
		const listing = pairs.flatMap((pair, p) => [`${pair.id}: ${pair.says}`, ...["a", "b"].map((side, s) => listItem(String(2 * p + s + 1), pair[side].text, [`sounds: ${pair[side].trait}`], "  "))]);
		const scope = {
			action: what,
			template: CHOOSE_RELAY,
			noun: "sample line",
			texts: lineItems.map((item) => item.text),
			numbers: lineItems.map((item) => item.number),
			listing,
			items: lineItems
		};
		if (!relay) requireTerminalOr(deps, what, CHOOSE_RELAY, [`${intro} Each line is numbered; the person may pick at most one line of a pair.`, ...listing], {
			pairs,
			items: lineItems
		});
		else if (!decided) throw decisionRequired(what, CHOOSE_RELAY, listing);
		const entryFor = (pair, choice, confirmation, source, picked) => ({
			id: `vl-${deps.randomHex(8)}`,
			kind: "choice",
			direction: pair[choice].trait,
			words: pair[choice].text,
			origin: {
				run_id: samples.run_id,
				pair: pair.id,
				chosen: choice,
				review_run_id: review.run_id
			},
			...picked ? { picked } : {},
			confirmation,
			source,
			recorded_at: at
		});
		const entries = [];
		let source = HUMAN_SOURCE;
		if (relay) {
			source = relayedSource(relay.from, relay.words);
			if (options.pickNone === true && pickText.length > 0) throw configError("invalid_pick", "--pick-none means no line of any pair, so it cannot be given with --pick-text. Nothing was recorded.");
			const picks = /* @__PURE__ */ new Map();
			for (const supplied of pickText) {
				const { pair, side } = lines[pickByText(scope, "pick-text", supplied)];
				const before = picks.get(pair.id);
				if (before !== void 0 && before !== side) throw configError("invalid_pick", `--pick-text names both lines of pair "${pair.id}"; the person picks at most one line of a pair. Nothing was recorded.`);
				picks.set(pair.id, side);
			}
			for (const pair of pairs) {
				const choice = picks.get(pair.id);
				if (choice !== void 0) entries.push(entryFor(pair, choice, relay.words, source, contentPick(pair[choice].text)));
			}
		} else {
			heading(deps.human, "Project setup: sample lines", [intro]);
			for (const [i, pair] of pairs.entries()) {
				deps.human.say(pairLines[i]);
				const answer = await deps.human.ask("Type a, b or neither. You can add why.");
				const choice = parseChoice(answer);
				if (choice === null) throw notReady("choice_unclear", `"${answer}" is not a, b or neither. Nothing was recorded.`);
				if (choice === "skip") continue;
				entries.push(entryFor(pair, choice, answer, HUMAN_SOURCE));
			}
			await confirm(deps.human, entries.length > 0 ? entries.map((e) => `${e.origin.pair}: "${brief(e.words)}" [${e.direction}]`) : ["no line picked; these sample lines are set aside"], "choice_declined");
		}
		const log = {
			schema: "bungo-voice-log/v1",
			entries: [...setup.voiceLog, ...entries]
		};
		if (entries.length > 0) writeJson(files.voiceLog, log);
		saveRun(project, samples, "adopted", `${entries.length} choice(s) recorded by a person`, at);
		const proposals = voiceUpdateProposals(log.entries, setup.voice?.recorded_at ?? null);
		return {
			exit: 0,
			data: {
				recorded: entries,
				source,
				voice_update_proposals: proposals
			},
			text: [...recorded(relay ? [
				`${entries.length} choice(s) in the voice log, ${sourceText(source)}: "${brief(relay.words, 200)}"`,
				...entries.map((e) => `${e.origin.pair}: "${brief(e.words)}" [${e.direction}]`),
				...entries.length === 0 ? ["no line picked; these sample lines are set aside"] : []
			] : [`${entries.length} choice(s) in the voice log`], ["bungo setup status"]), ...proposalLines(proposals)]
		};
	}
	if (action === "standard") {
		const what = "Choosing the project's scoring standard";
		const pickText = options.pickText ?? [];
		const barFlags = (options.keepText ?? []).length + (options.dropText ?? []).length + (options.editText ?? []).length;
		const relay = setupRelay(deps, options, what, pickText.length > 0 || options.pickNone === true || barFlags > 0, STANDARD_RELAY);
		const proposal = latestHeld(project, "standard");
		if (!proposal) throw notReady("standard_missing", "No proposed scoring standards are waiting. An agent can propose some: `bungo setup assist standard`.");
		const review = samplesReview(project, proposal);
		if (!review) throw notReady("standard_not_reviewed", "The proposed scoring standards have not passed an independent review, so they are not shown. Run `bungo setup assist standard-review` and collect it first.");
		if (review.verdict !== "pass") throw checkFailed("standard_review_failed", `The proposed scoring standards failed their independent review, so they are not shown:\n${review.findings.map((f) => `  - ${f.target ?? ""}: ${f.problem ?? ""}`).join("\n")}\nRun \`bungo setup assist standard\` for a new proposal.`, review.findings);
		const doc = frozenDoc(project, proposal);
		const contract = validateStandardProposal(doc);
		if (contract.length > 0) throw checkFailed("contract", `The proposal is not valid: ${contract.join("; ")}`);
		const shown = orderCandidates(doc.candidates);
		const intro = `${shown.length} scoring standards, proposed by an agent and reviewed independently. A standard says what copy is held to; it never replaces your own reading or your acceptance.`;
		const candidateLines = shown.map((candidate, i) => `${i + 1}) ${candidate.title}${candidate.recommended === true ? "   (recommended)" : ""}\n   why: ${candidate.reason}\n${candidate.bars.map(barLine).join("\n")}`);
		const barListing = (candidate, i) => candidate.bars.map((bar, j) => listItem(`${i + 1}.${j + 1}`, bar.description, [
			`kind: ${bar.kind}`,
			`passes when: ${bar.pass}`,
			...bar.evidence_source !== void 0 ? [`evidence from: ${bar.evidence_source}`] : []
		], "   "));
		const standardItems = shown.map((candidate, i) => ({
			number: String(i + 1),
			text: candidate.title,
			id: candidate.id,
			recommended: candidate.recommended === true,
			bars: candidate.bars.map((bar, j) => ({
				number: `${i + 1}.${j + 1}`,
				text: bar.description,
				id: bar.id
			}))
		}));
		const listing = shown.flatMap((candidate, i) => [listItem(String(i + 1), candidate.title, [
			...candidate.recommended === true ? ["recommended by the agent"] : [],
			`why: ${candidate.reason}`,
			"its bars, each named by its text:"
		]), ...barListing(candidate, i)]);
		if (!relay) requireTerminalOr(deps, what, STANDARD_RELAY, [`${intro} The person chooses one standard, or none, and says of each of its bars whether it stays, goes, or passes on their own criterion.`, ...listing], {
			candidates: shown,
			items: standardItems
		});
		else if (pickText.length === 0 && options.pickNone !== true) throw decisionRequired(what, STANDARD_RELAY, listing);
		let choice;
		let answer;
		let source = HUMAN_SOURCE;
		if (relay) {
			source = relayedSource(relay.from, relay.words);
			answer = relay.words;
			if (options.pickNone === true && (pickText.length > 0 || barFlags > 0)) throw configError("invalid_pick", "--pick-none chooses no standard, so it cannot be given with --pick-text, and there are no bars to name. Nothing was recorded.");
			if (pickText.length > 1) throw configError("invalid_pick", "--pick-text names one standard, by its title as shown. Nothing was recorded.");
			choice = options.pickNone === true ? "none" : shown[pickByText({
				action: what,
				template: STANDARD_RELAY,
				noun: "standard",
				texts: shown.map((c) => c.title),
				numbers: standardItems.map((item) => item.number),
				listing,
				items: standardItems
			}, "pick-text", pickText[0])];
		} else {
			heading(deps.human, "Project setup: the scoring standard", [intro]);
			for (const line of candidateLines) deps.human.say(line);
			answer = await deps.human.ask("Which one do you choose? Type its number, or none. You can add why.");
			choice = parseStandardChoice(answer, shown);
			if (choice === null) throw notReady("choice_unclear", `"${answer}" is not one of the numbers shown, or none. Nothing was recorded.`);
		}
		if (choice === "none") {
			saveRun(project, proposal, "adopted", "a person chose none of the proposed standards", at);
			return {
				exit: 0,
				data: {
					recorded: null,
					source
				},
				text: [relay ? `Nothing was recorded; the person chose none of the proposed standards (${sourceText(source)}: "${brief(relay.words, 200)}"). The project's scoring standard is unchanged.` : "Nothing was recorded; the project's scoring standard is unchanged.", "For a new proposal: bungo setup assist standard"]
			};
		}
		const bars = [];
		const tweaks = [];
		let picked;
		if (relay) {
			const place = shown.indexOf(choice);
			const barScope = {
				action: what,
				template: STANDARD_RELAY,
				noun: `bar of "${choice.title}"`,
				plural: `bars of "${choice.title}"`,
				texts: choice.bars.map((bar) => bar.description),
				numbers: choice.bars.map((_, j) => `${place + 1}.${j + 1}`),
				listing: [listItem(String(place + 1), choice.title, []), ...barListing(choice, place)],
				items: standardItems[place]?.bars ?? []
			};
			const named = /* @__PURE__ */ new Map();
			const name = (index, decision) => {
				const before = named.get(index);
				if (before !== void 0 && JSON.stringify(before) !== JSON.stringify(decision)) throw configError("invalid_pick", `Bar ${barScope.numbers[index]} of "${choice.title}" is named twice, as ${before.change} and as ${decision.change}. Name each bar once. Nothing was recorded.`);
				named.set(index, decision);
			};
			for (const item of options.keepText ?? []) name(pickByText(barScope, "keep-text", item), { change: "kept" });
			for (const item of options.dropText ?? []) name(pickByText(barScope, "drop-text", item), { change: "dropped" });
			for (const item of options.editText ?? []) {
				const { index, words } = pickEditByText(barScope, "edit-text", item, "<bar text>=<their pass criterion>");
				name(index, {
					change: "pass_rewritten",
					words
				});
			}
			const unnamed = choice.bars.flatMap((_, j) => named.has(j) ? [] : [j]);
			if (unnamed.length > 0) throw configError("bar_not_named", [
				`The person chose "${choice.title}"; the relay does not say what they decided about bar ${unnamed.map((j) => barScope.numbers[j]).join(", ")}. Name every bar of the standard once, by its text: --keep-text when it stays as shown, --drop-text when it goes, --edit-text "<bar text>=<their pass criterion>" when it passes on their own words. The standard recorded holds only what the person was shown. Its bars:`,
				...barScope.listing,
				`The relayed form: ${STANDARD_RELAY}. Nothing was recorded.`
			].join("\n"), { items: barScope.items });
			const pickedBars = [];
			for (const [j, bar] of choice.bars.entries()) {
				const decision = named.get(j);
				pickedBars.push({
					bar: bar.id,
					text: bar.description,
					change: decision.change
				});
				if (decision.change === "dropped") tweaks.push({
					bar: bar.id,
					change: "dropped",
					verbatim: relay.words
				});
				else if (decision.change === "pass_rewritten") {
					bars.push({
						...bar,
						pass: decision.words
					});
					tweaks.push({
						bar: bar.id,
						change: "pass_rewritten",
						verbatim: decision.words
					});
				} else bars.push(bar);
			}
			picked = {
				...contentPick(choice.title),
				bars: pickedBars
			};
		} else for (const bar of choice.bars) {
			deps.human.say(barLine(bar));
			const typed = await deps.human.ask(`Bar "${bar.id}": press Enter to keep it, type drop to leave it out, or type your own pass criterion.`);
			const parsed = parseBarAnswer(typed);
			if (parsed.change === "dropped") tweaks.push({
				bar: bar.id,
				change: "dropped",
				verbatim: typed
			});
			else if (parsed.change === "pass_rewritten") {
				bars.push({
					...bar,
					pass: parsed.pass
				});
				tweaks.push({
					bar: bar.id,
					change: "pass_rewritten",
					verbatim: typed
				});
			} else bars.push(bar);
		}
		if (bars.length === 0) throw notReady("standard_empty", "A standard needs at least one bar. Nothing was recorded.");
		if (!relay) await confirm(deps.human, [`"${choice.title}" with ${bars.length} bar(s) (${bars.map((b) => b.id).join(", ")}) is this project's scoring standard`], "standard_declined");
		const before = loadStandard(project);
		const standard = parseStandard({
			...standardView({
				schema: STANDARD_SCHEMA,
				title: choice.title,
				reason: choice.reason,
				bars
			}),
			origin: {
				run_id: proposal.run_id,
				candidate: choice.id,
				recommended: choice.recommended === true,
				review_run_id: review.run_id,
				goal_ref: proposal.context.goal?.id ?? ""
			},
			tweaks,
			...picked ? { picked } : {},
			confirmation: answer,
			source,
			recorded_at: at
		}, STANDARD_REL);
		writeJson(files.standard, standard);
		saveRun(project, proposal, "adopted", `a person chose "${choice.id}"`, at);
		return {
			exit: 0,
			data: {
				standard,
				sha256: standardDigest(standard)
			},
			text: [
				...recorded([`the project's scoring standard in ${STANDARD_REL}: "${standard.title}", ${bars.length} bar(s)${relay ? `, ${sourceText(source)}: "${brief(relay.words, 200)}"` : ""}`, ...relay ? tweaks.map((t) => `bar ${t.bar}: ${t.change === "dropped" ? "left out" : `passes when "${brief(t.verbatim)}"`}`) : []], ["bungo draft --story <id>"]),
				...before && standardDigest(before) !== standardDigest(standard) ? ["Work that was scored against the previous standard is now stale."] : [],
				"Passing it never publishes anything: your approval is still asked for before that."
			]
		};
	}
	if (action === "principles") {
		const what = "Confirming principle edits";
		const decided = (options.keepText ?? []).length > 0 || (options.editText ?? []).length > 0 || options.noEntries === true;
		const relay = setupRelay(deps, options, what, decided, PRINCIPLES_RELAY);
		const proposal = latestHeld(project, "principles");
		if (!proposal) throw notReady("principles_missing", "No proposed principle edits are waiting. An agent can propose some from your reactions: `bungo setup assist principles`.");
		const review = samplesReview(project, proposal);
		if (!review) throw notReady("principles_not_reviewed", "The proposed principle edits have not passed an independent review, so they are not shown. Run `bungo setup assist principles-review` and collect it first.");
		if (review.verdict !== "pass") throw checkFailed("principles_review_failed", `The proposed principle edits failed their independent review, so they are not shown:\n${review.findings.map((f) => `  - ${f.target ?? ""}: ${f.problem ?? ""}`).join("\n")}\nRun \`bungo setup assist principles\` for a new proposal.`, review.findings);
		const doc = frozenDoc(project, proposal);
		const given = principleTexts(project, proposal);
		if (!given) throw conflict("principles_changed", "A principle skill changed since these edits were proposed. Run `bungo setup assist principles` for a new proposal.");
		const contract = validatePrinciplesProposal(doc, {
			skills: given,
			entryIds: proposal.context.entries ?? [],
			points: proposal.context.points ?? []
		});
		if (contract.length > 0) throw checkFailed("contract", `The proposal is not valid: ${contract.join("; ")}`);
		const proposed = editsOf(doc);
		const byId = new Map(setup.voiceLog.map((e) => [e.id, e]));
		const intro = `${proposed.length} edit(s), proposed by an agent from what you said about drafts and reviewed independently. Only what you confirm changes anything.`;
		const editLines = proposed.map((edit) => {
			const said = edit.because.map((id) => byId.get(id)).filter((e) => e !== void 0);
			return [
				`${edit.id}: ${edit.change} in ${edit.skill}${edit.recurs !== void 0 ? ` (a ${edit.recurs} that came back)` : ""}`,
				...edit.find !== void 0 ? [`  now:  ${edit.find}`] : [],
				...edit.text !== void 0 ? [`  new:  ${edit.text}`] : [],
				"  it rests on what you said:",
				...said.map((e) => `    "${brief(e.words, 200)}"`),
				`  the agent's note: ${edit.note}`
			].join("\n");
		});
		const editItems = proposed.map((edit, i) => ({
			number: String(i + 1),
			text: principleEditText(edit),
			id: edit.id
		}));
		const listing = proposed.map((edit, i) => {
			const said = edit.because.map((id) => byId.get(id)).filter((e) => e !== void 0);
			return listItem(String(i + 1), editItems[i]?.text ?? "", [
				`id: ${edit.id}${edit.recurs !== void 0 ? ` (a ${edit.recurs} that came back)` : ""}`,
				"it rests on what you said:",
				...said.map((e) => `  "${brief(e.words, 200)}"`),
				`the agent's note: ${edit.note}`
			]);
		});
		if (!relay) requireTerminalOr(deps, what, PRINCIPLES_RELAY, [intro, ...listing], {
			edits: proposed,
			items: editItems
		});
		else if (!decided) throw decisionRequired(what, PRINCIPLES_RELAY, listing);
		const answered = [];
		let source = HUMAN_SOURCE;
		if (relay) {
			source = relayedSource(relay.from, relay.words);
			const kept = relayedSelection({
				action: what,
				template: PRINCIPLES_RELAY,
				noun: "edit",
				texts: editItems.map((item) => item.text),
				numbers: editItems.map((item) => item.number),
				listing,
				items: editItems
			}, options, null);
			for (const [i, edit] of proposed.entries()) answered.push({
				...edit,
				answer: relay.words,
				confirmed: kept.has(i),
				applied: false,
				...kept.has(i) ? { picked: contentPick(editItems[i]?.text ?? "") } : {}
			});
		} else {
			heading(deps.human, "Project setup: principle edits from your reactions", [intro]);
			for (const [i, edit] of proposed.entries()) {
				deps.human.say(editLines[i]);
				const answer = await deps.human.ask("Make this edit? [y] yes  ·  [n] no");
				answered.push({
					...edit,
					answer,
					confirmed: answer.trim().toLowerCase() === "y" || answer.trim().toLowerCase() === "yes",
					applied: false
				});
			}
		}
		const wanted = answered.filter((e) => e.confirmed);
		if (!relay) await confirm(deps.human, wanted.length > 0 ? wanted.map((e) => `${e.id}: ${e.change} in ${e.skill}`) : ["no edit; these proposals are set aside"], "principles_declined");
		const sources = loadSources(project);
		for (const edit of wanted) {
			const skill = sources.skills[edit.skill];
			const root = skill ? sources.roots[skill.root] : void 0;
			if (!skill || !root || root.kind !== "in-repo") continue;
			const dir = path.join(rootDir(project, sources, skill.root), ...skill.path.split("/"));
			const files = skillMarkdown(project, sources, edit.skill).map((f) => f.path);
			const entryFile = skill.entry ?? "SKILL.md";
			const target = edit.change === "add" ? entryFile : files.find((rel) => fs.readFileSync(path.join(dir, ...rel.split("/")), "utf8").includes(edit.find ?? ""));
			if (target === void 0) continue;
			const full = path.join(dir, ...target.split("/"));
			const next = applyPrincipleEdit(fs.readFileSync(full, "utf8"), edit);
			if (next === null) continue;
			writeFileAtomic(full, next);
			edit.applied = true;
			edit.file = path.relative(project.root, full).split(path.sep).join("/");
		}
		const update = {
			id: `principles-${deps.randomHex(8)}`,
			run_id: proposal.run_id,
			review_run_id: review.run_id,
			edits: answered,
			entries: proposal.context.entries ?? [],
			source,
			recorded_at: at
		};
		const file = {
			schema: "bungo-principles-updates/v1",
			updates: [...loadPrinciplesUpdates(project), update]
		};
		writeJson(files.principlesUpdates, file);
		saveRun(project, proposal, "adopted", `${wanted.length} edit(s) confirmed by a person`, at);
		const applied = wanted.filter((e) => e.applied);
		const byHand = wanted.filter((e) => !e.applied);
		return {
			exit: 0,
			data: { update },
			text: [
				...recorded([relay ? `${wanted.length} principle edit(s) the person confirmed (${wanted.map((e) => e.id).join(", ") || "none"}), in ${SETUP_REL}/principles-updates.json, ${sourceText(source)}: "${brief(relay.words, 200)}"` : `${wanted.length} principle edit(s) you confirmed, in ${SETUP_REL}/principles-updates.json`, ...applied.map((e) => `${e.id} written into ${e.file}`)], applied.length > 0 ? ["review the change to the skill files, then: bungo lock"] : ["bungo setup status"]),
				...byHand.map((e) => `Not written by bungo (the skill is kept outside this project, or the passage moved): ${e.id}, ${e.change} in ${e.skill}. Make it there by hand.`),
				"The count of reactions towards the next principles update starts over from here."
			]
		};
	}
	if (action === "log") {
		const what = "Recording voice-log entries";
		const decided = (options.keepText ?? []).length > 0 || (options.editText ?? []).length > 0 || options.noEntries === true;
		const relay = setupRelay(deps, options, what, decided, LOG_RELAY);
		const run = latestHeld(project, "voice-log");
		if (!run) throw notReady("no_proposals", "No proposed voice-log entries are waiting. An agent can propose some: `bungo setup assist voice-log`.");
		const doc = frozenDoc(project, run);
		const contract = validateVoiceLogProposal(doc, run.context.refs ?? []);
		if (contract.length > 0) throw checkFailed("contract", `The proposal is not valid: ${contract.join("; ")}`);
		const onRecord = new Map(personWords(project, setup).map((w) => [w.ref, w]));
		const proposed = doc.entries;
		const intro = "An agent proposes these voice-log entries from words you already said. Only what you confirm is recorded.";
		const proposalLine = (proposal) => {
			const words = onRecord.get(proposal.source_ref);
			return words ? `You said (${words.ref}, ${sourceText(words.source)}):\n  ${words.text}\nProposed direction: ${proposal.direction}\nThe agent's note: ${proposal.note}` : null;
		};
		const logItems = proposed.map((proposal, i) => {
			const words = onRecord.get(proposal.source_ref);
			return {
				number: String(i + 1),
				text: words ? `${proposal.direction}: ${words.text}` : null,
				source_ref: proposal.source_ref
			};
		});
		const listing = proposed.map((proposal, i) => {
			const words = onRecord.get(proposal.source_ref);
			return words ? listItem(String(i + 1), logItems[i]?.text ?? "", [`the proposed direction, then words you said (${words.ref}, ${sourceText(words.source)})`, `the agent's note: ${proposal.note}`]) : `${i + 1}) Skipped: the record ${proposal.source_ref} is no longer there; it cannot be filed.`;
		});
		if (!relay) requireTerminalOr(deps, what, LOG_RELAY, [`${intro} Each entry reads "<proposed direction>: <the words you said>".`, ...listing], {
			entries: proposed,
			items: logItems
		});
		else if (!decided) throw decisionRequired(what, LOG_RELAY, listing);
		const entryFor = (proposal, words, direction, confirmation, source, picked) => ({
			id: `vl-${deps.randomHex(8)}`,
			kind: "feedback",
			direction,
			words: words.text,
			origin: {
				run_id: run.run_id,
				ref: words.ref
			},
			agent_note: proposal.note,
			...picked ? { picked } : {},
			confirmation,
			source,
			recorded_at: at
		});
		const entries = [];
		let source = HUMAN_SOURCE;
		if (relay) {
			source = relayedSource(relay.from, relay.words);
			const kept = relayedSelection({
				action: what,
				template: LOG_RELAY,
				noun: "entry",
				plural: "entries",
				texts: logItems.map((item) => item.text),
				numbers: logItems.map((item) => item.number),
				listing,
				items: logItems
			}, options, "<the entry's text>=<the direction in their words>");
			for (const [i, own] of [...kept.entries()].sort((a, b) => a[0] - b[0])) {
				const proposal = proposed[i];
				const words = onRecord.get(proposal.source_ref);
				entries.push(entryFor(proposal, words, own ?? proposal.direction, relay.words, source, contentPick(logItems[i]?.text ?? "")));
			}
		} else {
			heading(deps.human, "Project setup: the voice log", [intro]);
			for (const proposal of proposed) {
				const words = onRecord.get(proposal.source_ref);
				if (!words) {
					deps.human.say(`Skipped: the record ${proposal.source_ref} is no longer there.`);
					continue;
				}
				deps.human.say(proposalLine(proposal));
				const answer = await deps.human.ask("File this in the voice log? [y] yes  ·  [n] no  ·  or `direction: <your words>` to file it under a different direction.");
				const parsed = parseLogAnswer(answer, proposal.direction);
				if (!parsed.record) continue;
				entries.push(entryFor(proposal, words, parsed.direction, answer, HUMAN_SOURCE));
			}
			await confirm(deps.human, entries.length > 0 ? entries.map((e) => `"${brief(e.words)}" [${e.direction}]`) : ["no entry; these proposals are set aside"], "log_declined");
		}
		const log = {
			schema: "bungo-voice-log/v1",
			entries: [...setup.voiceLog, ...entries]
		};
		if (entries.length > 0) writeJson(files.voiceLog, log);
		saveRun(project, run, "adopted", `${entries.length} entr(ies) confirmed by a person`, at);
		const proposals = voiceUpdateProposals(log.entries, setup.voice?.recorded_at ?? null);
		return {
			exit: 0,
			data: {
				recorded: entries,
				source,
				voice_update_proposals: proposals
			},
			text: [...recorded(relay ? [`${entries.length} voice-log entr${entries.length === 1 ? "y" : "ies"}, ${sourceText(source)}: "${brief(relay.words, 200)}"`, ...entries.map((e) => `"${brief(e.words)}" [${e.direction}]`)] : [`${entries.length} voice-log entr${entries.length === 1 ? "y" : "ies"}`], ["bungo setup status"]), ...proposalLines(proposals)]
		};
	}
	if (action === "decide") {
		const supersede = options.supersede === true;
		const template = `bungo setup decide --flag <id prefix>${supersede ? " --supersede" : ""} ${RELAY_HINT}`;
		const relay = relayed(deps, options, "Recording a decision about a contradiction", template);
		if (!relay) requirePerson(deps.human, deps.env, "Recording a decision about a contradiction", template);
		if (options.flag === void 0) throw configError("flag_required", "setup decide needs --flag <id prefix>. See `bungo setup status`.");
		const prefix = options.flag;
		const undecided = contradictionStatus(project, loadSources(project), setup).filter((f) => !f.decided && f.id.startsWith(prefix));
		const live = undecided.filter((f) => f.live);
		const decidedHits = decisionStates(setup.decisions).filter((d) => d.state === "current" && d.flag_id.startsWith(prefix));
		let flag;
		let earlier;
		let first;
		if (!supersede) {
			const hits = live.length > 0 ? live : undecided;
			const hit = hits[0];
			if (hits.length === 1 && hit !== void 0) {
				first = hit;
				flag = {
					...hit,
					voice_skill: setup.voiceCheck.voice.skill
				};
			} else if (hits.length === 0 && decidedHits.length === 1) {
				const old = decidedHits[0];
				const short = old.flag_id.slice(0, 12);
				throw configError("flag_decided", `Contradiction ${short} is already decided: decision ${old.id.slice(0, 12)}, ${sourceText(old.source)}, recorded ${stamp(old.recorded_at, deps.timeZone)}: "${brief(old.verbatim, 200)}". Nothing was recorded. If the person changed their mind, record their new words as a revision; the earlier decision stays on record as superseded:\n  bungo setup decide --flag ${short} --supersede ${RELAY_HINT}\n  (at a terminal: bungo setup decide --flag ${short} --supersede)`, {
					flag_id: old.flag_id,
					decision: old.id,
					command: `bungo setup decide --flag ${short} --supersede ${RELAY_HINT}`
				});
			} else throw configError("flag_not_found", `"${prefix}" does not name exactly one undecided contradiction. See \`bungo setup status\`.`);
		} else {
			const hit = decidedHits[0];
			if (decidedHits.length === 1 && hit !== void 0) {
				earlier = hit;
				const old = currentDecision(setup.decisions, hit.flag_id);
				const raised = setup.voiceCheck?.flags.find((f) => f.id === hit.flag_id);
				flag = {
					id: old.flag_id,
					voice_skill: old.voice_skill,
					voice_sentence: old.voice_sentence,
					other_skill: old.other_skill,
					other_sentence: old.other_sentence,
					...raised ? {
						problem: raised.problem,
						recommendation: raised.recommendation
					} : {}
				};
			} else if (decidedHits.length === 0 && undecided.length === 1) {
				const short = undecided[0].id.slice(0, 12);
				throw configError("flag_not_decided", `Contradiction ${short} has no decision yet, so there is nothing to supersede. Nothing was recorded. Record the person's first decision without --supersede:\n  bungo setup decide --flag ${short} ${RELAY_HINT}`, { flag_id: undecided[0].id });
			} else throw configError("flag_not_found", `"${prefix}" does not name exactly one decided contradiction to revise. See \`bungo setup status\`.`);
		}
		let verbatim;
		let source = HUMAN_SOURCE;
		if (relay) {
			verbatim = relay.words;
			source = relayedSource(relay.from, relay.words);
		} else {
			heading(deps.human, "Project setup: a contradiction to decide", [`The voice and "${flag.other_skill}" disagree:\n  voice: ${flag.voice_sentence}\n  ${flag.other_skill}: ${flag.other_sentence}${flag.problem !== void 0 ? `\nProblem: ${flag.problem}\nThe reviewer suggests: ${flag.recommendation ?? ""}` : ""}`, ...earlier ? [`You decided before (${earlier.id.slice(0, 12)}, ${sourceText(earlier.source)}): "${brief(earlier.verbatim, 200)}". Your new decision supersedes it; it stays on record as superseded.`] : []]);
			verbatim = await deps.human.ask("What do you decide? Answer in your own words: for example that both stay as they are, or which one gives way.");
			if (verbatim.trim() === "") throw notReady("decision_empty", "No answer was typed. Nothing was recorded.");
			await confirm(deps.human, [`your decision about this pair of sentences: "${brief(verbatim, 200)}"`], "decision_declined");
		}
		const decision = {
			flag_id: flag.id,
			voice_skill: flag.voice_skill,
			voice_sentence: flag.voice_sentence,
			other_skill: flag.other_skill,
			other_sentence: flag.other_sentence,
			verbatim,
			source,
			recorded_at: at,
			...earlier ? { supersedes: earlier.id } : {}
		};
		const file = {
			schema: "bungo-voice-check-decisions/v1",
			decisions: [...setup.decisions, decision]
		};
		writeJson(files.decisions, file);
		if (earlier) {
			const { voice_skill: _voiceSkill, ...decided } = flag;
			const id = decisionId(decision);
			return {
				exit: 0,
				data: {
					decided,
					source,
					decision: id,
					supersedes: earlier.id
				},
				text: recorded([relay ? `the person's new decision ${id.slice(0, 12)} about this pair of sentences, ${sourceText(source)}: "${brief(verbatim, 200)}". It supersedes ${earlier.id.slice(0, 12)}, which stays on record as superseded` : `your new decision ${id.slice(0, 12)}. It supersedes ${earlier.id.slice(0, 12)}, which stays on record as superseded.`], ["bungo setup status"])
			};
		}
		return {
			exit: 0,
			data: {
				decided: first,
				source
			},
			text: recorded([relay ? `the person's decision about this pair of sentences, which will not be flagged again unless the wording of either one changes, ${sourceText(source)}: "${brief(verbatim, 200)}"` : "your decision. This pair of sentences will not be flagged again unless the wording of either one changes."], ["bungo setup status"])
		};
	}
	throw configError("unknown_action", `Unknown setup action "${action}". Use ${SETUP_ACTIONS.join(", ")}.`);
}
const MAX_MATERIAL_BYTES = 5242880;
const DEFAULT_MATERIAL_KIND = "material";
function safeFileName(file) {
	const base = path.basename(file).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+/, "");
	return base === "" ? "material" : base;
}
function readMaterial(abs, shown) {
	let stat;
	try {
		stat = fs.lstatSync(abs);
	} catch {
		throw configError("material_missing", `Material "${shown}" was not found.`);
	}
	if (!stat.isFile()) throw configError("material_not_a_file", `Material "${shown}" is not a regular file.`);
	if (stat.size > MAX_MATERIAL_BYTES) throw configError("material_too_large", `Material "${shown}" is larger than ${MAX_MATERIAL_BYTES} bytes.`);
	return {
		abs,
		sha256: hashFile(abs),
		bytes: stat.size
	};
}
function uniqueName(name, taken) {
	let out = name;
	for (let i = 2; taken.has(out); i++) out = `${i}-${name}`;
	taken.add(out);
	return out;
}
/** How a path a person gave is remembered: inside the project as it is, else by its file name only. */
function shownPath(project, abs) {
	const rel = path.relative(project.root, abs);
	return rel.startsWith("..") || path.isAbsolute(rel) ? path.basename(abs) : rel.split(path.sep).join("/");
}
/**
* Copy files into the story's evidence and return their entries. A file that
* is already attached, byte for byte, is not attached twice.
*/
function attachMaterial(project, story, files, at) {
	const have = story.material ?? [];
	const taken = new Set(have.map((m) => m.name));
	const added = [];
	const sources = files.map((file) => {
		if (file.kind === "fetched") throw configError("material_kind_reserved", `The kind "${FETCHED_KIND}" is for what bungo's own fill step fetched from the original sources. Use another word for a file you attach.`);
		return readMaterial(file.abs, file.shown);
	});
	checkDraftKinds(story.id, have, files, sources);
	for (const [i, file] of files.entries()) {
		const source = sources[i];
		if ([...have, ...added].some((m) => m.sha256 === source.sha256)) continue;
		const name = safeFileName(file.abs);
		const rel = `${materialRel(story.id)}/${source.sha256.slice(0, 12)}-${name}`;
		const copy = path.join(project.root, ...rel.split("/"));
		ensureDir(path.dirname(copy));
		fs.copyFileSync(source.abs, copy);
		if (hashFile(copy) !== source.sha256) throw conflict("material_changed", `Material "${file.shown}" changed while it was copied.`);
		added.push({
			name: uniqueName(name, taken),
			kind: file.kind,
			sha256: source.sha256,
			bytes: source.bytes,
			path: rel,
			from: shownPath(project, source.abs),
			added_at: at
		});
	}
	return added;
}
/**
* Refuse files whose kinds would give a story two base drafts, or a base
* draft and a prior draft (D-24). A file already attached byte for byte under
* the other of the two kinds is refused too: attaching it again would leave
* its old kind in place without a word.
*/
function checkDraftKinds(storyId, have, files, sources) {
	const after = have.map((m) => ({
		name: m.name,
		kind: m.kind
	}));
	const seen = new Set(have.map((m) => m.sha256));
	for (const [i, file] of files.entries()) {
		const sha = sources[i]?.sha256 ?? "";
		const same = have.find((m) => m.sha256 === sha);
		if (same && isDraftKind(file.kind) && same.kind !== file.kind) throw draftKindError(storyId, {
			code: "draft_kinds_mixed",
			base: [file.kind === "base-draft" ? file.shown : same.name],
			prior: [file.kind === "prior-draft" ? file.shown : same.name]
		});
		if (seen.has(sha)) continue;
		seen.add(sha);
		after.push({
			name: file.shown,
			kind: file.kind
		});
	}
	const problem = draftKindProblem(after);
	if (problem) throw draftKindError(storyId, problem);
}
/** The refusal for draft kinds that cannot stand together, exit 2. */
function draftKindError(storyId, problem) {
	const quoted = (names) => names.map((n) => `"${n}"`).join(", ");
	const meaning = `A ${BASE_DRAFT_KIND} is the version of the piece to rewrite: the writer starts from it and keeps every passage the person did not ask to change. A ${PRIOR_DRAFT_KIND} is an earlier version the writer must not copy.`;
	if (problem.code === "base_draft_twice") return configError("base_draft_twice", [
		`Story ${storyId} can have one ${BASE_DRAFT_KIND}, and this would give it ${problem.base.length}: ${quoted(problem.base)}. Nothing was attached.`,
		meaning,
		`Ask the person which version to rewrite. To replace the base draft: bungo story remove-material --story ${storyId} <name>, then bungo story add-material --story ${storyId} <path> --kind ${BASE_DRAFT_KIND}. An earlier version that is not the base can go in as --kind ${PRIOR_DRAFT_KIND} only once no ${BASE_DRAFT_KIND} is attached.`
	].join("\n"), problem);
	return configError("draft_kinds_mixed", [
		`Story ${storyId} cannot have a ${BASE_DRAFT_KIND} (${quoted(problem.base)}) and a ${PRIOR_DRAFT_KIND} (${quoted(problem.prior)}) at once. Nothing was attached.`,
		`They mean opposite things. ${meaning}`,
		`Ask the person which one they mean. Take the other out first: bungo story remove-material --story ${storyId} <name>, then attach the file with the kind they chose: bungo story add-material --story ${storyId} <path> --kind ${BASE_DRAFT_KIND}|${PRIOR_DRAFT_KIND}`
	].join("\n"), problem);
}
/**
* Everything a story is written from: what was attached to it, and the files
* its own layer names. Layer files are copied into the story's evidence here
* (unless `write` is false), so a packet always reads the host's copy and the
* bytes a round was written from stay on record.
*/
function resolveMaterial(project, story, layers, write) {
	const out = [];
	const taken = /* @__PURE__ */ new Set();
	for (const item of story.material ?? []) {
		const file = path.join(project.root, ...item.path.split("/"));
		if (!exists(file) || hashFile(file) !== item.sha256) throw conflict("material_changed", `The host's copy of material "${item.name}" (${item.path}) is missing or no longer matches its recorded digest. Attach it again: bungo story add-material --story ${story.id} <path>`);
		out.push({
			name: uniqueName(item.name, taken),
			kind: item.kind,
			sha256: item.sha256,
			bytes: item.bytes,
			file,
			rel: item.path,
			from: item.from,
			...item.fetched ? { fetched_round: item.fetched.round } : {}
		});
	}
	for (const ref of storyBrief(layers).material) {
		const source = readMaterial(path.resolve(project.root, ref.path), ref.path);
		if (out.some((m) => m.sha256 === source.sha256)) continue;
		const name = safeFileName(ref.path);
		const rel = `${materialRel(story.id)}/${source.sha256.slice(0, 12)}-${name}`;
		const copy = path.join(project.root, ...rel.split("/"));
		if (write && (!exists(copy) || hashFile(copy) !== source.sha256)) {
			ensureDir(path.dirname(copy));
			fs.copyFileSync(source.abs, copy);
			if (hashFile(copy) !== source.sha256) throw conflict("material_changed", `Material "${ref.path}" changed while it was copied.`);
		}
		out.push({
			name: uniqueName(name, taken),
			kind: ref.kind ?? DEFAULT_MATERIAL_KIND,
			sha256: source.sha256,
			bytes: source.bytes,
			file: write ? copy : source.abs,
			rel,
			from: ref.path
		});
	}
	return [...out.filter((m) => m.fetched_round === void 0), ...out.filter((m) => m.fetched_round !== void 0)];
}
function sizeText(bytes) {
	return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} kB`;
}
function newStory(options) {
	return {
		schema: "bungo-story/v1",
		id: checkId("story", options.story),
		...options.brand !== void 0 ? { brand: checkId("brand", options.brand) } : {},
		...options.series !== void 0 ? { series: checkId("series", options.series) } : {},
		status: "active",
		...options.topic !== void 0 && options.topic.trim() !== "" ? { topic: options.topic.trim() } : {},
		revision: 1,
		records: []
	};
}
/** Create a story file, attach its material, and return it. Refuses to replace a story. */
function createStory(deps, project, options) {
	const file = storyFile(project, options.story);
	if (exists(file)) throw conflict("story_exists", `Story "${options.story}" already exists in ${LEDGER_DIR}/stories/. Nothing was changed.`);
	const story = newStory(options);
	if (story.brand !== void 0) requireBrandLayer(project, story.brand);
	const material = attachMaterial(project, story, options.material.map((given) => ({
		abs: path.resolve(deps.cwd, given),
		shown: given,
		kind: options.kind ?? DEFAULT_MATERIAL_KIND
	})), deps.now().toISOString());
	const complete = {
		...story,
		...material.length > 0 ? { material } : {}
	};
	writeJson(file, complete);
	return complete;
}
function storyLines(story, topic) {
	return [
		...story.brand !== void 0 ? [`  brand: ${story.brand}`] : [],
		`  topic: ${topic ?? "none yet"}`,
		...(story.material ?? []).map((m) => `  material: ${materialLine(m)}`),
		...(story.material ?? []).length === 0 ? ["  material: none attached"] : []
	];
}
const STORY_ACTIONS = [
	"add",
	"add-material",
	"remove-material",
	"topic",
	"brand",
	"show"
];
/** How one material entry is shown in a line. */
function materialLine(m) {
	return `${m.name} (${m.kind}, ${sizeText(m.bytes)}, sha256 ${m.sha256.slice(0, 12)})${draftKindNote(m.kind)}`;
}
/** What a material line adds for the two kinds that are a version of the piece itself. */
function draftKindNote(kind) {
	if (kind === "prior-draft") return ": an earlier draft of this piece; the writer is told not to copy it and the brief does not cite it";
	if (kind === "base-draft") return ": the base draft of this piece; the writer starts from it, keeps every passage the person did not ask to change and lists what it removed or rewrote, and the brief does not cite it";
	return "";
}
/**
* A warning for each attached file that looks like a draft of the piece (its
* name or its kind holds the word "draft", see looksLikeDraft) and is not attached
* as one. Nothing is refused: the person knows what the file is.
*/
function draftLikeWarnings(storyId, added) {
	return added.filter((m) => !isDraftKind(m.kind) && (looksLikeDraft(m.name) || looksLikeDraft(m.kind))).map((m) => `"${m.name}" (kind ${m.kind}) looks like a draft of this piece. If it is one, ask the person which it is, and attach it as that: --kind ${PRIOR_DRAFT_KIND} for an earlier version the writer must not copy, or --kind ${BASE_DRAFT_KIND} for the version to rewrite, which the writer starts from and keeps what the person did not ask to change. Either way the brief does not cite it as evidence: bungo story remove-material --story ${storyId} ${m.name}, then bungo story add-material --story ${storyId} <path> --kind ${PRIOR_DRAFT_KIND}|${BASE_DRAFT_KIND}`);
}
/** The material taken out of a story so far, newest last. */
function removals(story) {
	return story.records.filter((r) => r.type === "material-removal");
}
const DIGEST_PREFIX = /^[0-9a-f]{4,64}$/;
/** Which entries a reference names: the one with that name, or every one whose sha256 starts with it. */
function materialMatches(items, ref) {
	const byName = items.filter((m) => m.name === ref);
	if (byName.length > 0) return byName;
	const hex = ref.toLowerCase();
	return DIGEST_PREFIX.test(hex) ? items.filter((m) => m.sha256.startsWith(hex)) : [];
}
/**
* `bungo story remove-material`: take material out of a story. A new
* revision; the removed entries are kept in a `material-removal` record, the
* host's copies stay in the evidence, and draft records that cite them keep
* citing them. Nothing a person said is recorded, so it needs no terminal and
* no relay; it refuses from a run's shell like every story change.
*/
function removeMaterial(deps, project, id, refs) {
	if (refs.length === 0) throw configError("material_required", "story remove-material needs the name or sha256 of each file to take out: bungo story remove-material --story <id> <name|sha256>...");
	const ctx = loadContext(project, id);
	const story = ctx.story;
	const current = story.material ?? [];
	const listed = current.map((m) => `${m.name} (sha256 ${m.sha256.slice(0, 12)})`).join(", ");
	const taking = [];
	const already = [];
	for (const ref of refs) {
		const hits = materialMatches(current, ref.trim());
		if (hits.length > 1) throw configError("ambiguous_material", `"${ref}" names more than one file of story ${id}: ${hits.map((m) => `${m.name} (sha256 ${m.sha256.slice(0, 12)})`).join(", ")}. Give its name or more of its sha256. Nothing was changed.`, {
			ref,
			matches: hits.map((m) => ({
				name: m.name,
				sha256: m.sha256
			}))
		});
		const hit = hits[0];
		if (hit) {
			if (!taking.includes(hit)) taking.push(hit);
			continue;
		}
		const gone = removals(story).flatMap((record) => record.removed.map((m) => ({
			record,
			m
		}))).filter(({ m }) => materialMatches([m], ref.trim()).length > 0);
		const last = gone[gone.length - 1];
		if (last) {
			already.push({
				ref,
				name: last.m.name,
				sha256: last.m.sha256,
				record: last.record.id,
				revision: last.record.revision
			});
			continue;
		}
		const fromLayer = storyBrief(ctx.layers).material.find((item) => safeFileName(item.path) === ref.trim() || item.path === ref.trim());
		if (fromLayer) throw configError("material_from_layer", `"${ref}" is named by the story's rules layer (${fromLayer.path}), not attached to the story. Take it out of that layer's "material"; bungo does not write story-rules/. Nothing was changed.`);
		throw configError("unknown_material", `Story ${id} has no material "${ref}". ${current.length > 0 ? `Its material: ${listed}.` : "It has none."} Give a name or a sha256 (or the start of one). Nothing was changed.`, {
			ref,
			material: current.map((m) => ({
				name: m.name,
				sha256: m.sha256
			}))
		});
	}
	const alreadyLines = already.map((a) => `"${a.ref}": ${a.name} (sha256 ${a.sha256.slice(0, 12)}) was already taken out at revision ${a.revision} (${a.record}); nothing to do.`);
	if (taking.length === 0) return {
		exit: 0,
		data: {
			story: id,
			revision: story.revision,
			removed: [],
			already_removed: already,
			material: current
		},
		text: [...alreadyLines, `Nothing changed: story ${id} stays at revision ${story.revision}.`]
	};
	const names = new Set(taking.map((m) => m.name));
	const citedBy = story.records.filter((r) => r.type === "draft").map((r) => ({
		draft: r.id,
		round: r.round,
		claims: (r.material_check ?? []).filter((c) => c.material !== void 0 && names.has(c.material)).map((c) => c.id)
	})).filter((r) => r.claims.length > 0);
	const record = {
		type: "material-removal",
		id: `material-removal-${deps.randomHex(8)}`,
		removed: taking,
		asked: refs.filter((ref) => !already.some((a) => a.ref === ref)),
		cited_by: citedBy,
		revision: story.revision + 1,
		recorded_at: deps.now().toISOString()
	};
	const next = updateStory(project, id, story.revision, (now) => ({
		...now,
		material: (now.material ?? []).filter((m) => !taking.includes(m) && !names.has(m.name)),
		records: [...now.records, record]
	}));
	return {
		exit: 0,
		data: {
			story: id,
			revision: next.revision,
			record: record.id,
			removed: taking,
			already_removed: already,
			cited_by: citedBy,
			material: next.material ?? []
		},
		text: [
			`Took ${taking.length} file(s) out of story ${id}'s material (revision ${next.revision}, ${record.id}). Later rounds are not given them.`,
			...taking.map((m) => `  - ${materialLine(m)}`),
			...citedBy.map((c) => `  Round ${c.round} (${c.draft}) cites it in its material check (${c.claims.join(", ")}); that record keeps it, as history.`),
			`  The host's copies stay in ${materialRel(id)}/ for the record; the removed entries are kept in ${record.id}.`,
			...alreadyLines,
			`Next: bungo story show --story ${id}  ·  bungo draft --story ${id}`
		]
	};
}
function requireBrandLayer(project, brand) {
	const rel = `${RULES_DIR}/layers/brand/${brand}.json`;
	if (!exists(path.join(project.root, rel))) throw configError("brand_layer_missing", `No layer for brand "${brand}". Write ${rel} first.`);
}
/**
* `bungo story <action>`: what a piece is about and what it is written from.
*   add           a new story, with a topic and material when given
*   add-material  attach files (an existing script, an outline, notes); the
*                 host copies and hashes them into the story's evidence
*   topic         say what the piece is about
*   brand         attach an existing brand layer
*   show          the story as bungo sees it
*/
function cmdStory(deps, projectDir, action, options) {
	const project = openProject(projectDir ?? deps.cwd);
	const id = options.story;
	if (action === "show") {
		const ctx = loadContext(project, id);
		const material = resolveMaterial(project, ctx.story, ctx.layers, false);
		const loop = draftState(ctx.story, ctx.maxRounds);
		const removed = removals(ctx.story).flatMap((record) => record.removed.map((m) => ({
			m,
			record
		})));
		return {
			exit: 0,
			data: {
				story: id,
				revision: ctx.story.revision,
				...ctx.story.brand !== void 0 ? { brand: ctx.story.brand } : {},
				topic: ctx.topic,
				genre: packetGenre(ctx.genre),
				modules: ctx.modules.switches,
				material: material.map(({ file: _file, ...rest }) => rest),
				removed_material: removed.map(({ m, record }) => ({
					...m,
					removed_by: record.id,
					removed_at: record.recorded_at,
					revision: record.revision
				})),
				draft: {
					rounds: loop.rounds.length,
					next: loop.next,
					...leftOutNow(ctx.story, loop)
				}
			},
			text: [
				`Story ${id} (revision ${ctx.story.revision})`,
				...ctx.story.brand !== void 0 ? [`  brand: ${ctx.story.brand}`] : [],
				`  topic: ${ctx.topic ?? "none yet"}`,
				`  genre: ${ctx.genre ? `${ctx.genre.id}${ctx.genre.kind !== void 0 ? ` (kind: ${ctx.genre.kind})` : ""}` : "none named"}`,
				`  modules: ${moduleLine(ctx.modules)}`,
				...material.length === 0 ? ["  material: none"] : [],
				...material.map((m) => `  material: ${materialLine(m)}`),
				...removed.map(({ m, record }) => `  removed: ${m.name} (${m.kind}, sha256 ${m.sha256.slice(0, 12)}) at revision ${record.revision}, ${record.recorded_at.slice(0, 10)}`),
				...draftLoopLines(id, loop, ctx.maxRounds, ctx.story)
			]
		};
	}
	requireHost(deps.env, "Changing a story");
	if (action === "remove-material") return removeMaterial(deps, project, id, options.material);
	if (action === "brand") {
		if (options.brand === void 0) throw configError("brand_required", "story brand needs --brand <id>.");
		const brand = checkId("brand", options.brand);
		const story = loadStory(project, id);
		requireBrandLayer(project, brand);
		return {
			exit: 0,
			data: {
				story: id,
				revision: updateStory(project, id, story.revision, (current) => ({
					...current,
					brand
				})).revision,
				brand
			},
			text: [`Story ${id} uses brand ${brand}.`, `Next: bungo story show --story ${id}`]
		};
	}
	if (action === "add") {
		const story = createStory(deps, project, options);
		return {
			exit: 0,
			data: {
				story: story.id,
				revision: story.revision,
				...story.brand !== void 0 ? { brand: story.brand } : {},
				topic: story.topic ?? null,
				material: story.material ?? []
			},
			text: [
				`Created story ${story.id} in ${LEDGER_DIR}/stories/.`,
				...storyLines(story, story.topic ?? null),
				...draftLikeWarnings(story.id, story.material ?? []).map((w) => `Warning: ${w}`),
				`Next: bungo draft --story ${story.id}`
			]
		};
	}
	if (action === "add-material") {
		if (options.material.length === 0) throw configError("material_required", "story add-material needs at least one file: bungo story add-material --story <id> <path>...");
		const story = loadStory(project, id);
		const added = attachMaterial(project, story, options.material.map((given) => ({
			abs: path.resolve(deps.cwd, given),
			shown: given,
			kind: options.kind ?? DEFAULT_MATERIAL_KIND
		})), deps.now().toISOString());
		const next = added.length > 0 ? updateStory(project, id, story.revision, (current) => ({
			...current,
			material: [...current.material ?? [], ...added]
		})) : story;
		const warnings = draftLikeWarnings(id, added);
		return {
			exit: 0,
			data: {
				story: id,
				revision: next.revision,
				added,
				material: next.material ?? [],
				warnings
			},
			text: [
				added.length > 0 ? `Attached ${added.length} file(s) to story ${id}; the host's copies are in ${materialRel(id)}/.` : `Nothing new: these files are already attached to story ${id}, byte for byte.`,
				...added.map((m) => `  ${materialLine(m)}`),
				...warnings.map((w) => `Warning: ${w}`),
				`Next: bungo draft --story ${id}`
			]
		};
	}
	if (action === "topic") {
		const topic = options.topic?.trim() ?? "";
		if (topic === "") throw configError("topic_required", "story topic needs the topic: bungo story topic --story <id> \"<what the piece is about>\"");
		return {
			exit: 0,
			data: {
				story: id,
				revision: updateStory(project, id, loadStory(project, id).revision, (current) => ({
					...current,
					topic
				})).revision,
				topic
			},
			text: [`Story ${id} is about: ${topic}`, `Next: bungo draft --story ${id}`]
		};
	}
	throw configError("unknown_action", `Unknown story action "${action}". Use ${STORY_ACTIONS.join(", ")}.`);
}
const FIRST_STORY = "first-story";
/** The roles a draft round always needs a route for. */
const DRAFT_ROUTES = ["copy.writer", "copy.reviewer"];
function writeNew(project, rel, value, created) {
	const file = path.join(project, ...rel.split("/"));
	if (exists(file)) return;
	if (typeof value === "string") writeFileAtomic(file, value);
	else writeJson(file, value);
	created.push(rel);
}
/**
* `bungo init`: lay out a project and a first story. Routing is written as
* placeholders the person fills in: bungo names no model. No goal, voice or
* standard is written either; those are a person's.
*/
async function cmdInit(deps, projectDir, options) {
	requireHost(deps.env, "Setting up a project");
	const root = path.resolve(projectDir ?? deps.cwd);
	const storyId = checkId("story", options.story ?? FIRST_STORY);
	const brand = options.brand !== void 0 ? checkId("brand", options.brand) : void 0;
	if (options.maxRounds !== void 0 && (!Number.isInteger(options.maxRounds) || options.maxRounds < 1)) throw configError("invalid_max_rounds", "--max-rounds takes a whole number of at least 1.");
	if (options.genre !== void 0 && !/^[a-z0-9][a-z0-9-]*$/.test(options.genre)) throw configError("invalid_genre", "A genre id uses lowercase letters, digits and \"-\".");
	for (const given of options.material) readMaterial(path.resolve(deps.cwd, given), given);
	if (options.genreKind !== void 0 && options.genre === void 0) throw configError("genre_required", "--genre-kind describes a genre; give --genre <id> too.");
	const created = [];
	const fresh = !exists(path.join(root, RULES_DIR));
	if (!fresh && (options.genre !== void 0 || options.maxRounds !== void 0)) throw configError("project_exists", `--genre and --max-rounds lay out a new project. This one exists already: set "genres", "genre" and "review_loop" in ${RULES_DIR}/layers/ yourself. Nothing was changed.`);
	if (fresh && path.dirname(root) !== root) {
		let outer = null;
		try {
			outer = openProject(path.dirname(root));
		} catch (error) {
			if (!(error instanceof BungoError)) throw error;
		}
		if (outer) throw conflict("nested_project", `This folder is inside a bungo project (${RULES_DIR}/ exists in a parent folder). Nothing was changed. To add a story to that project: bungo story add --story <id>`);
	}
	if (!fresh && options.story === void 0) throw conflict("already_a_project", `${RULES_DIR}/ already exists here. Nothing was changed. To add a story: bungo init --story <id>, or bungo story add --story <id>.`);
	if (fresh) {
		const placeholder = {
			kind: "",
			model: "",
			effort: ""
		};
		writeNew(root, `${RULES_DIR}/layers/shared.json`, {
			schema: "bungo-layer/v1",
			layer: "shared",
			id: "shared",
			skills: {
				principles: [],
				style: []
			},
			routing: Object.fromEntries(DRAFT_ROUTES.map((key) => [key, placeholder])),
			...options.maxRounds !== void 0 ? { review_loop: { max_rounds: options.maxRounds } } : {},
			modules: Object.fromEntries(MODULES.map((id) => [id, false])),
			...options.genre !== void 0 ? {
				genres: { [options.genre]: {
					...options.genreKind !== void 0 && options.genreKind.trim() !== "" ? { kind: options.genreKind.trim() } : {},
					skills: { principles: [] }
				} },
				genre: options.genre
			} : {}
		}, created);
		writeNew(root, `${RULES_DIR}/skill-sources.json`, {
			schema: "bungo-skill-sources/v1",
			roots: { house: {
				kind: "in-repo",
				path: `${RULES_DIR}/skills`
			} },
			skills: {}
		}, created);
		if (brand !== void 0) writeNew(root, `${RULES_DIR}/layers/brand/${brand}.json`, {
			schema: "bungo-layer/v1",
			layer: "brand",
			id: brand
		}, created);
		for (const dir of [
			`${RULES_DIR}/skills`,
			`${RULES_DIR}/setup`,
			`${LEDGER_DIR}/stories`,
			ROADMAP_DIR
		]) ensureDir(path.join(root, ...dir.split("/")));
		writeNew(root, `${STATE_DIR}/config.json`, {
			hc: {
				executable: "hc",
				labels: {}
			},
			isolation: "strict"
		}, created);
		const ignore = path.join(root, ".gitignore");
		const line = `${STATE_DIR}/`;
		const current = exists(ignore) ? fs.readFileSync(ignore, "utf8") : "";
		if (!current.split(/\r?\n/).includes(line)) {
			writeFileAtomic(ignore, `${current}${current === "" || current.endsWith("\n") ? "" : "\n"}${line}\n`);
			created.push(".gitignore");
		}
	}
	const project = openProject(root);
	if (!fresh && brand !== void 0) requireBrandLayer(project, brand);
	const story = createStory(deps, project, {
		story: storyId,
		...brand !== void 0 ? { brand } : {},
		material: options.material,
		...options.topic !== void 0 ? { topic: options.topic } : {},
		...options.kind !== void 0 ? { kind: options.kind } : {}
	});
	created.push(`${LEDGER_DIR}/stories/${storyId}.json`);
	for (const item of story.material ?? []) created.push(item.path);
	let goalRecorded = false;
	if (fresh && deps.human.interactive) {
		heading(deps.human, "bungo init", ["The project is laid out. One thing only you can give: who this project writes for."]);
		if (await yesNo(deps.human, "Record the project's default goal now? It is five short answers.")) try {
			goalRecorded = await recordSetupGoal(deps, project, loadSetup(project)) !== null;
		} catch (error) {
			if (!(error instanceof BungoError)) throw error;
			deps.human.say("No goal was recorded. You can do it later: bungo setup goal");
		}
	}
	const steps = [];
	if (fresh) {
		steps.push(`Fill in the two routes in ${RULES_DIR}/layers/shared.json ("${DRAFT_ROUTES.join("\" and \"")}"): kind is the agent CLI, then its model and effort. bungo names no model.`);
		if (options.maxRounds === void 0) steps.push(`Add "review_loop": {"max_rounds": <n>} to the same file: how many rounds are written before bungo asks you to accept or raise it. bungo has no number of its own.`);
		steps.push(`Put your principle and style skills under ${RULES_DIR}/skills/, register them in ${RULES_DIR}/skill-sources.json and in the layer's "skills", then run: bungo lock`);
		if (options.genre === void 0) steps.push(`Optional: declare the genres you write in under "genres" and choose one with "genre". A genre can carry its own principle skills and switch modules, e.g. {"kind": "fiction", "modules": {"fact_check": false}}.`);
		if (!goalRecorded) steps.push(`Say who this project writes for: bungo setup goal at a terminal, or relay the person's exact words: ${SETUP_GOAL_RELAY}`);
	}
	if (story.topic === void 0 && (story.material ?? []).length === 0) steps.push(`Say what the piece is about, or attach what it is written from: bungo story topic --story ${storyId} "<topic>"  ·  bungo story add-material --story ${storyId} <path>...`);
	steps.push(`Write a round: bungo draft --story ${storyId}`);
	steps.push(`Say how it reads: bungo feel --story ${storyId}   ·   take one: bungo accept --story ${storyId}`);
	return {
		exit: 0,
		data: {
			project: ".",
			fresh,
			story: storyId,
			created,
			goal_recorded: goalRecorded,
			modules: Object.fromEntries(MODULES.map((id) => [id, false])),
			next_steps: steps
		},
		text: [
			fresh ? `Laid out a bungo project with story ${storyId}.` : `Added story ${storyId} to this project.`,
			...created.map((rel) => `  created ${rel}`),
			...storyLines(story, story.topic ?? null),
			"Next steps:",
			...steps.map((step, i) => `  ${i + 1}. ${step}`),
			...fresh ? ["Research, outline and fact check are optional modules. They are off until a rules layer switches them on."] : []
		]
	};
}
const NO_DRAFT_CAP = "No round cap is set. A draft loop needs to know when to stop and ask you to accept: add \"review_loop\": {\"max_rounds\": <n>} to a rules layer. bungo has no number of its own.";
const NO_FILL_CAP = "The fill module is on and no rules layer says what it may spend. Add \"fill\": {\"max_attempts\": <n>, \"max_gaps\": <n>} to a rules layer: how many times one round may send an agent to fetch, and how many gaps one fetch is given. bungo has no number of its own. Or switch the module off: \"modules\": {\"fill\": false}.";
const STANDARD_HINT = "No scoring standard is set, so the reviewer judged from the principles and the goal alone. To set one: bungo setup assist standard";
/**
* Readings of the material of other stories, offered to this one. The rule
* is one a person can check: the other story is written in the same genre,
* its topic shares at least one term with this one, and a person confirmed
* the reading at a terminal. A story that has a reading of its own gets none.
*/
function findSeeds(project, story, genre, topic, feedback) {
	if (genre === null || topic === null) return [];
	if (materialReadings(story).length > 0) return [];
	if (feedback?.entries.some((e) => e.field === "material_reading")) return [];
	const seeds = [];
	for (const id of listStoryIds(project)) {
		if (id === story.id) continue;
		try {
			const other = loadStory(project, id);
			const entries = materialReadings(other);
			if (entries.length === 0) continue;
			const layers = loadLayers(project, other);
			const otherTopic = storyBrief(layers).topic ?? other.topic ?? null;
			const because = seedReason({
				genre,
				topic
			}, {
				genre: resolveGenre(layers)?.id ?? null,
				topic: otherTopic
			});
			if (because && otherTopic !== null) seeds.push({
				story: id,
				topic: otherTopic,
				because,
				entries
			});
		} catch (error) {
			if (!(error instanceof BungoError)) throw error;
		}
	}
	return seeds;
}
/** The goal a round is written for: this piece's own when it has one, else the project's default. */
function draftGoal(story, setup) {
	const goals = story.records.filter((r) => r.type === "goal" && r.stage === "copy" && fromPerson(r.source));
	const own = goals[goals.length - 1];
	if (own) return {
		id: own.id,
		answers: own.answers,
		recorded_at: own.recorded_at,
		from: "story"
	};
	if (setup.goal && fromPerson(setup.goal.source)) return {
		id: SETUP_DEFAULT_GOAL,
		answers: setup.goal.answers,
		recorded_at: setup.goal.recorded_at,
		from: "project-default"
	};
	throw notReady("goal_missing", `No goal is on record: who the piece is for, what they should do and what they take away. A person says it once for the project with \`bungo setup goal\`, or for this piece with \`bungo goal --story ${story.id}\`. bungo does not write a goal.`);
}
/**
* Put together everything a round is written from, out of the project's own
* settings: genre, modules, skills, routes, goal, standard, round cap,
* topic and material. Nothing here asks anyone anything.
*/
function assembleDraft(project, storyId, write) {
	assertModel();
	const story = loadStory(project, storyId);
	const layers = loadLayers(project, story);
	const lock = loadLock(project);
	const locked = lockedInfo(lock);
	const genre = resolveGenre(layers);
	const modules = resolveModules(layers, genre);
	const plan = draftPlan(modules.switches);
	const planProblems = draftPlanProblems(plan);
	if (planProblems.length > 0) throw configError("invalid_draft_plan", planProblems.join("; "), planProblems);
	const choice = latestTechniqueChoice(story.records);
	const picked = choice && choice.picked.length > 0 ? choice : null;
	const pickLayer = picked ? techniqueLayer(picked.id, picked.picked.map((p) => p.skill)) : null;
	const composed = plan.map((def) => {
		const composition = composeRules(pickLayer && TECHNIQUE_STEPS.includes(def.id) ? [...layers, pickLayer] : layers, def.stage, def.role, locked);
		if (!composition.route) throw noRoute(composition, `the ${def.id} step`);
		adapterFor(composition.route.kind);
		return {
			def,
			composition,
			route: composition.route
		};
	});
	const capInfo = reviewLoopCap(layers);
	if (!capInfo) throw configError("no_round_cap", NO_DRAFT_CAP);
	const fillInfo = modules.switches.fill ? fillCaps(layers) : void 0;
	if (modules.switches.fill && !fillInfo) throw configError("no_fill_cap", NO_FILL_CAP);
	const setup = loadSetup(project);
	const goal = draftGoal(story, setup);
	const topic = storyBrief(layers).topic ?? story.topic ?? null;
	const material = resolveMaterial(project, story, layers, write);
	const kindProblem = draftKindProblem(material);
	if (kindProblem) throw draftKindError(storyId, kindProblem);
	if (topic === null && material.length === 0) throw notReady("nothing_to_write_from", `Story "${storyId}" has neither a topic nor material, so there is nothing to write from. bungo story topic --story ${storyId} "<what it is about>"  ·  bungo story add-material --story ${storyId} <path>...`);
	const standard = loadStandard(project);
	const warnings = [];
	const everySkill = [...new Set(composed.flatMap((c) => c.composition.skills.map((s) => s.id)))];
	let sources = null;
	const closures = /* @__PURE__ */ new Map();
	if (everySkill.length > 0) {
		if (!lock) throw conflict("no_lock", `${RULES_DIR}/skills-lock.json does not exist. Run \`bungo lock\` and review it first.`);
		sources = loadSources(project);
		const all = /* @__PURE__ */ new Set();
		for (const item of composed) {
			const closure = skillClosure(lock, item.composition.skills.map((s) => s.id));
			const needed = [...closure.selected, ...closure.referenced];
			closures.set(item.def.id, {
				selected: closure.selected,
				needed
			});
			for (const id of needed) all.add(id);
			for (const warning of closure.warnings) if (!warnings.includes(warning)) warnings.push(warning);
		}
		const ids = [...all];
		const drift = verifyLock(lock, observeSkills(project, sources, ids), ids);
		if (drift.length > 0) throw conflict("lock_drift", `Skills differ from the lock. \`draft\` never rewrites the lock; review and run \`bungo lock\`.\n${drift.map((d) => `  ${d.id}: ${d.kind} — ${d.detail}`).join("\n")}`, drift);
	}
	const steps = composed.map((item) => {
		const closure = closures.get(item.def.id) ?? {
			selected: [],
			needed: []
		};
		return {
			...item,
			skills: closure.needed.map((id) => {
				const entry = lock.skills[id];
				if (!entry) throw conflict("skill_not_locked", `Skill "${id}" has no lock entry.`);
				return {
					id,
					axis: entry.axis,
					why: closure.selected.includes(id) ? "selected" : "referenced",
					entry: entry.entry,
					path: `packet/skills/${entry.source.root}/${entry.source.path}`,
					skill_sha256: entry.skill_sha256,
					tree_sha256: entry.tree_sha256
				};
			})
		};
	});
	const writer = steps.find((s) => s.def.id === "write");
	const setupCheck = checkSetup(project, setup, lock, sources, "copy", writer.composition.skills.map((s) => s.id));
	warnings.push(...setupCheck.warnings, ...setupCheck.blockers.map((b) => b.message));
	warnings.push(...standardWarnings(standard));
	const hints = [];
	if (!standard) hints.push(STANDARD_HINT);
	if (!genre) hints.push("No genre is named for this piece. To have principles assembled per genre, declare \"genres\" and choose one with \"genre\" in a rules layer.");
	const loop = draftState(story, capInfo.max_rounds);
	const filedFeedback = loop.reaction ? feedbackOf(story, loop.reaction.id) : null;
	const feedback = filedFeedback?.status === "dropped" ? null : filedFeedback;
	if (loop.reaction && !filedFeedback && composeFeel(layers, locked).route) hints.push(loop.reaction.source.kind === "replay" ? `The replayed words about round ${loop.reaction.round} were not taken apart into entries, so this round is written from the words alone. To have that done first, run the same \`bungo feel --replay\` command again; it picks the replay up.` : `What you said about round ${loop.reaction.round} was not taken apart into entries, so this round is written from the words alone. To go through them first: bungo feel --story ${storyId}`);
	const seeds = findSeeds(project, story, genre?.id ?? null, topic, feedback);
	return {
		project,
		story,
		layers,
		genre,
		modules,
		topic,
		material,
		goal,
		standard,
		cap: {
			max_rounds: capInfo.max_rounds,
			from: `${capInfo.from.layer}:${capInfo.from.layer_id}`
		},
		fill: fillInfo ? {
			max_attempts: fillInfo.max_attempts,
			max_gaps: fillInfo.max_gaps,
			from: `${fillInfo.from.layer}:${fillInfo.from.layer_id}`
		} : null,
		fetched: null,
		steps,
		lock,
		sources,
		loop,
		feedback,
		seeds,
		techniques: picked ? {
			input: "techniques",
			choice: picked.id,
			effects: picked.effects,
			picked: picked.picked.map((p) => ({
				skill: p.skill,
				title: p.title
			}))
		} : null,
		reframe: reframeInForce(story, loop, goal, material),
		round: loop.rounds.length + 1,
		warnings,
		hints,
		rewrite: null
	};
}
/**
* The base copy a rewrite starts from: the variant the person accepted, or
* the variant named with --from, or the latest round's v1. The text is read
* from the round's own evidence, as the host holds it — never from a file
* the person or an agent hands in now.
*/
function rewriteBase(project, story, fromVariant) {
	const rounds = story.records.filter((r) => r.type === "draft");
	const textOf = (record, variant) => {
		try {
			return readRound(project, record, story).variants.find((v) => v.id === variant)?.text ?? null;
		} catch {
			return null;
		}
	};
	if (fromVariant !== void 0) {
		for (const record of [...rounds].reverse()) {
			const text = textOf(record, fromVariant);
			if (text !== null) return {
				draft: record.id,
				variant: fromVariant,
				text
			};
		}
		throw notReady("base_variant_missing", `No draft round of story "${story.id}" has a variant "${fromVariant}". Nothing was written.`);
	}
	const acceptance = [...story.records].reverse().find((r) => r.type === "acceptance" && r.stage === "copy");
	if (acceptance) {
		const record = rounds.find((r) => r.id === acceptance.draft);
		const text = record ? textOf(record, acceptance.variant) : null;
		if (text !== null) return {
			draft: acceptance.draft,
			variant: acceptance.variant,
			text
		};
	}
	const latest = rounds[rounds.length - 1];
	if (!latest) throw notReady("nothing_to_rewrite", `Story "${story.id}" has no draft round yet, so there is no base copy to rewrite. Write one first: bungo draft --story ${story.id}`);
	const text = textOf(latest, "v1");
	if (text === null) throw notReady("nothing_to_rewrite", `The latest round of story "${story.id}" has no v1 variant to rewrite. Nothing was written.`);
	return {
		draft: latest.id,
		variant: "v1",
		text
	};
}
/**
* The script of a rewrite record, as the host holds it: read from the
* rewrite step's candidate dir, checked against its recorded digest, with
* the host's frozen copy as fallback — the same rule as readRound. Never
* from a file the person or an agent hands in now.
*/
function readRewriteScript(project, storyId, record) {
	const run = listDraftRuns(project, storyId).find((r) => r.step === "rewrite" && r.rewrite_id === record.id);
	if (!run) throw conflict("evidence_missing", `The rewrite step of ${record.id} has no run on record, so its script cannot be read. Nothing was written.`);
	const evidence = evidenceRel(storyId, run.run_id);
	const dir = [path.join(project.root, ...evidence.split("/"), "candidate"), frozenDir(project, run.run_id)].find((candidate) => candidateDigest(scanDir(candidate)) === run.tree_sha256);
	if (dir === void 0) throw conflict("evidence_changed", `The evidence of the rewrite step of ${record.id} (${evidence}) no longer matches its recorded digest, and the host has no other copy of those bytes. It will not be used.`);
	const doc = readCandidateJson(dir, SCRIPT_FILE);
	const goalRef = doc.goal_ref;
	const problems = validateScript(doc, typeof goalRef === "string" ? goalRef : null);
	const scenes = scenesOf(doc);
	if (problems.length > 0 || scenes.length === 0) throw conflict("evidence_changed", `The script of ${record.id} does not read as a script (${problems.join("; ") || "no scenes"}). It will not be used.`);
	return {
		script: {
			schema: "bungo-script/v1",
			goal_ref: typeof goalRef === "string" ? goalRef : null,
			scenes
		},
		evidence: path.join(project.root, ...evidence.split("/"), "candidate")
	};
}
/**
* The base of a rewrite from a previous rewrite (D-37): the previous
* script, with its text as the host holds it. The draft and variant still
* name the accepted base draft the voiceover comes from.
*/
function rewriteBaseFromRewrite(project, story, rewriteId) {
	const record = story.records.find((r) => r.type === "rewrite" && r.id === rewriteId);
	if (!record) throw notReady("rewrite_missing", `Story "${story.id}" has no rewrite "${rewriteId}". Nothing was written.`);
	const { script, evidence } = readRewriteScript(project, story.id, record);
	return {
		draft: record.base.draft,
		variant: record.base.variant,
		text: scriptText(script),
		rewrite: record.id,
		script,
		evidence
	};
}
/**
* Put together everything a rewrite is written from, out of the project's
* own settings: the same genre, goal, standard, topic and material as a
* draft round, the base copy, the style word and the person to align to.
* The steps are brief, rewrite, align. The rewrite and align steps compose
* for the script stage; when no script route is declared for a role, the
* story's copy route for that role is used — the routes still come from the
* project's layers, and bungo still picks no model (D-35).
*/
function assembleRewrite(deps, project, storyId, style, alignTo, fromVariant, fromRewrite) {
	assertModel();
	const story = loadStory(project, storyId);
	const layers = loadLayers(project, story);
	const lock = loadLock(project);
	const locked = lockedInfo(lock);
	const genre = resolveGenre(layers);
	const modules = resolveModules(layers, genre);
	if (fromVariant !== void 0 && fromRewrite !== void 0) throw configError("conflicting_base", `A rewrite starts from one base: --from names a draft variant, --from-rewrite names a previous rewrite. Both were given. Nothing was written.`);
	const fromPrevious = fromRewrite === void 0 ? null : rewriteBaseFromRewrite(project, story, fromRewrite);
	const reaction = fromPrevious === null ? null : latestReactionToRewrite(story, fromRewrite);
	if (fromPrevious !== null && reaction === null) throw notReady("no_rewrite_reaction", `No reaction to rewrite ${fromRewrite} is on record yet. Say how it reads first: bungo feel --story ${storyId} --rewrite ${fromRewrite}. Nothing was written.`);
	const base = fromPrevious === null ? rewriteBase(project, story, fromVariant) : {
		draft: fromPrevious.draft,
		variant: fromPrevious.variant,
		text: fromPrevious.text,
		rewrite: fromPrevious.rewrite
	};
	const number = story.records.filter((r) => r.type === "rewrite").length + 1;
	const id = `rewrite-r${number}-${deps.randomHex(8)}`;
	const defs = [draftStep("brief"), ...REWRITE_STEPS];
	const choice = latestTechniqueChoice(story.records);
	const picked = choice && choice.picked.length > 0 ? choice : null;
	const pickLayer = picked ? techniqueLayer(picked.id, picked.picked.map((p) => p.skill)) : null;
	const composed = defs.map((def) => {
		const stepLayers = pickLayer && TECHNIQUE_STEPS.includes(def.id) ? [...layers, pickLayer] : layers;
		const composition = composeRules(stepLayers, def.stage, def.role, locked);
		let route = composition.route;
		if (!route && (def.id === "rewrite" || def.id === "align")) route = composeRules(stepLayers, "copy", def.role, locked).route;
		if (!route) throw noRoute(composition, `the ${def.id} step`);
		adapterFor(route.kind);
		return {
			def,
			composition,
			route
		};
	});
	const goal = draftGoal(story, loadSetup(project));
	const topic = storyBrief(layers).topic ?? story.topic ?? null;
	const material = resolveMaterial(project, story, layers, true);
	const kindProblem = draftKindProblem(material);
	if (kindProblem) throw draftKindError(storyId, kindProblem);
	const standard = loadStandard(project);
	const warnings = [];
	const everySkill = [...new Set(composed.flatMap((c) => c.composition.skills.map((s) => s.id)))];
	let sources = null;
	const closures = /* @__PURE__ */ new Map();
	if (everySkill.length > 0) {
		if (!lock) throw conflict("no_lock", `${RULES_DIR}/skills-lock.json does not exist. Run \`bungo lock\` and review it first.`);
		sources = loadSources(project);
		const all = /* @__PURE__ */ new Set();
		for (const item of composed) {
			const closure = skillClosure(lock, item.composition.skills.map((s) => s.id));
			const needed = [...closure.selected, ...closure.referenced];
			closures.set(item.def.id, {
				selected: closure.selected,
				needed
			});
			for (const id of needed) all.add(id);
			for (const warning of closure.warnings) if (!warnings.includes(warning)) warnings.push(warning);
		}
		const ids = [...all];
		const drift = verifyLock(lock, observeSkills(project, sources, ids), ids);
		if (drift.length > 0) throw conflict("lock_drift", `Skills differ from the lock. \`rewrite\` never rewrites the lock; review and run \`bungo lock\`.\n${drift.map((d) => `  ${d.id}: ${d.kind} — ${d.detail}`).join("\n")}`, drift);
	}
	const steps = composed.map((item) => {
		const closure = closures.get(item.def.id) ?? {
			selected: [],
			needed: []
		};
		return {
			...item,
			skills: closure.needed.map((id) => {
				const entry = lock.skills[id];
				if (!entry) throw conflict("skill_not_locked", `Skill "${id}" has no lock entry.`);
				return {
					id,
					axis: entry.axis,
					why: closure.selected.includes(id) ? "selected" : "referenced",
					entry: entry.entry,
					path: `packet/skills/${entry.source.root}/${entry.source.path}`,
					skill_sha256: entry.skill_sha256,
					tree_sha256: entry.tree_sha256
				};
			})
		};
	});
	warnings.push(...standardWarnings(standard));
	const hints = [];
	if (!standard) hints.push(STANDARD_HINT);
	if (!genre) hints.push("No genre is named for this piece. To have principles assembled per genre, declare \"genres\" and choose one with \"genre\" in a rules layer.");
	const voiceSkill = alignTo === null ? false : steps.filter((s) => s.def.id === "rewrite" || s.def.id === "align").flatMap((s) => s.skills).some((s) => s.id.toLowerCase().includes(alignTo.toLowerCase().replace(/[^a-z0-9]+/g, "-")));
	if (alignTo !== null && !voiceSkill) hints.push(`No voice skill for "${alignTo}" is composed, so the alignment step cannot check its voice markers against one; they stay unconfirmed. To compose one, declare a style skill for that person in a rules layer.`);
	const loop = draftState(story, reviewLoopCap(layers)?.max_rounds ?? number);
	const seeds = findSeeds(project, story, genre?.id ?? null, topic, null);
	return {
		project,
		story,
		layers,
		genre,
		modules,
		topic,
		material,
		goal,
		standard,
		cap: {
			max_rounds: number,
			from: "rewrite: one rewrite per invocation"
		},
		fill: null,
		fetched: null,
		steps,
		lock,
		sources,
		loop,
		feedback: null,
		seeds,
		techniques: picked ? {
			input: "techniques",
			choice: picked.id,
			effects: picked.effects,
			picked: picked.picked.map((p) => ({
				skill: p.skill,
				title: p.title
			}))
		} : null,
		reframe: reframeInForce(story, loop, goal, material),
		round: number,
		warnings,
		hints,
		rewrite: {
			id,
			style,
			align_to: alignTo,
			base,
			voice_skill: voiceSkill,
			previous: fromPrevious === null ? null : {
				id: fromPrevious.rewrite,
				script: fromPrevious.script,
				evidence: fromPrevious.evidence
			},
			reaction
		}
	};
}
/** How many entries a feedback record holds, by field, in a few words. */
function entryCounts(entries) {
	return FEEDBACK_FIELDS.map((field) => ({
		field,
		count: entries.filter((e) => e.field === field).length
	})).filter((f) => f.count > 0).map((f) => `${f.count} ${f.field}`).join(" · ");
}
/**
* What a person should know about a round that was written from a replay:
* that nobody confirmed it, or that they have since said the words are not
* theirs. A round stays on record either way; this is what keeps it marked.
*/
function replayNotes(story, round, storyId) {
	const from = story.records.find((r) => r.type === "reaction" && r.id === round.answers);
	if (from?.source.kind !== "replay") return [];
	if (disowned(story, from.id)) return [`this round was written from replayed words (from "${from.source.said_at}") that you said are NOT yours. It does not answer anything you said.`];
	return feedbackConfirmed(feedbackOf(story, from.id)) ? [] : [`this round was written from feedback that was ${replayMark(from.source)}. To go through it first: bungo feel --story ${storyId}`];
}
/** How a replay is named wherever its words or entries are shown. */
function replayMark(source) {
	return `REPLAYED from "${source.said_at}", not confirmed by the person`;
}
function routeText(route) {
	return `${route.kind} ${route.model} (${route.effort}, ${resolvePermissionMode(route.permission_mode)})`;
}
/** What was assembled for a round, for the person to read. Not a question. */
function assemblyLines(deps, asm) {
	const writer = asm.steps.find((s) => s.def.id === "write");
	const reviewer = asm.steps.find((s) => s.def.id === "review");
	const selected = (step, axis) => step.skills.filter((s) => s.why === "selected" && s.axis === axis).map((s) => s.id);
	const list = (ids) => ids.length > 0 ? ids.join(", ") : "none";
	const writerIds = new Set(writer.skills.filter((s) => s.why === "selected").map((s) => s.id));
	const reviewerOnly = reviewer.skills.filter((s) => s.why === "selected" && !writerIds.has(s.id) && s.axis !== "persona").map((s) => `${s.id} [${s.axis}]`);
	const persona = [...new Set(asm.steps.flatMap((step) => step.skills.filter((s) => s.why === "selected" && s.axis === "persona").map((s) => s.id)))];
	const genre = asm.genre;
	const lines = [
		`Draft round ${asm.round} of ${asm.cap.max_rounds} for story ${asm.story.id}. Assembled from the project's settings; nothing here needs your approval:`,
		`  genre:       ${genre ? `${genre.id}${genre.kind !== void 0 ? ` (kind: ${genre.kind})` : ""}, declared in ${genre.from.layer}:${genre.from.layer_id}, chosen by ${genre.chosen_by.layer}:${genre.chosen_by.layer_id}` : "none named"}`,
		`  topic:       ${asm.topic ?? "none; the material says what it is about"}`,
		`  material:    ${asm.material.length > 0 ? asm.material.map((m) => `${m.name} (${m.kind}, ${sizeText(m.bytes)})`).join(", ") : "none"}`,
		`  goal:        ${asm.goal.from === "story" ? "this piece's own" : "the project's default"}, recorded ${stamp(asm.goal.recorded_at, deps.timeZone)}`,
		`                 for: ${asm.goal.answers.audience}`,
		`                 to do: ${asm.goal.answers.desired_action}`,
		`                 takes away: ${asm.goal.answers.takeaway}`,
		`  principles:  ${list(selected(writer, "principles"))}`,
		`  style:       ${list(selected(writer, "style"))}`,
		`  route:       ${list(selected(writer, "route"))}`,
		...persona.length > 0 ? [`  persona:     ${persona.join(", ")}`] : [],
		...reviewerOnly.length > 0 ? [`  reviewer +:  ${reviewerOnly.join(", ")}`] : [],
		`  modules:     ${moduleLine(asm.modules)}`,
		`  standard:    ${asm.standard ? `"${asm.standard.title}" (${asm.standard.bars.map((b) => b.id).join(", ")}); the reviewer notes each bar` : "none; the reviewer judges from the principles and the goal"}`,
		`  round cap:   ${asm.cap.max_rounds} (review_loop.max_rounds, ${asm.cap.from})`,
		`  fill:        ${asm.fill ? `on: when the brief finds gaps, an agent fetches the original sources for up to ${asm.fill.max_gaps} of them, in at most ${asm.fill.max_attempts} attempt(s) (fill, ${asm.fill.from}); then the material check is made again` : "off: gaps are listed, and nothing is fetched"}`,
		`  steps:       ${asm.steps.map((s) => `${s.def.id}: ${routeText(s.route)}${FILL_STEPS.includes(s.def.id) ? "*" : ""}`).join("  →  ")}`,
		...asm.fill ? ["                 * only when the brief finds a gap"] : []
	];
	if (asm.loop.reaction) {
		const reaction = asm.loop.reaction;
		lines.push(`  you said:    "${brief(reaction.words, 160)}"${reaction.source.kind === "replay" ? `  (${replayMark(reaction.source)})` : ""}`, `  direction:   ${reaction.direction.from === "none" ? "none chosen; your words are the direction" : directionLabel(reaction.direction)}`);
		const feedback = asm.feedback;
		if (feedback) lines.push(`  feedback:    ${feedback.entries.length > 0 ? `${feedback.entries.length} entr${feedback.entries.length === 1 ? "y" : "ies"} (${entryCounts(feedback.entries)})` : "no entry"}, ${feedback.status === "confirmed" ? "confirmed by the person" : "taken from the replay by an agent, UNCONFIRMED"}; the writer answers each, the reviewer checks each`);
		if ((feedback ? anchoredEntries(feedback.entries) : []).length > 0) lines.push("  rhetoric:    every rhetorical line needs a real quote in the material; lines without one are rejected");
	}
	if (asm.reframe) lines.push(`  terms:       ${asm.reframe.packet.terms.map((t) => `${proposedText(t)}${t.origin === "new" ? " [NEW]" : ""} for "${brief(t.quote, 40)}"`).join("; ")}; confirmed by you, the writer uses each as its meaning allows, the reviewer checks each`);
	for (const seed of asm.seeds) lines.push(`  seed:        how you read the material of story ${seed.story} is offered to the writer (same genre ${seed.because.genre}; both topics mention ${seed.because.terms.slice(0, 4).map((t) => `"${t}"`).join(", ")})`);
	return lines;
}
/** The steps of the fill module. They run only when the brief found a gap, under the project's own cap. */
const FILL_STEPS = ["fill", "recheck"];
/** Which earlier steps of a round a step reads. */
const STEP_READS = {
	brief: [],
	fill: [],
	recheck: [],
	research: [],
	outline: ["research"],
	write: ["research", "outline"],
	"fact-check": ["write", "research"],
	review: [
		"write",
		"research",
		"outline",
		"fact-check"
	],
	rewrite: [],
	align: ["rewrite"]
};
function stripRun(target) {
	const { run_id: _ignored, ...rest } = target;
	return rest;
}
/** The contract of one draft step, for the host's check of its candidate dir. */
function draftCollectSpec(project, run) {
	const def = draftStep(run.step) ?? rewriteStep(run.step);
	return {
		required: def.required,
		optional: def.optional,
		contract: (candidateDir) => {
			const doc = readCandidateJson(candidateDir, def.required[0] ?? "");
			const targets = run.review_targets.map(stripRun);
			switch (run.step) {
				case "brief": return validateBrief(doc, {
					goalId: run.goal_id,
					goal: run.goal_answers ?? null,
					materialNames: run.inputs.filter((input) => input.name.startsWith(MATERIAL_INPUT)).map((input) => input.name.slice(MATERIAL_INPUT.length))
				});
				case "fill": return validateFill(doc, {
					gapIds: (run.fill_gaps ?? []).map((gap) => gap.id),
					present: scanDir(candidateDir).filter((entry) => entry.type === "file").map((entry) => entry.path)
				});
				case "recheck": return validateRecheck(doc, {
					ids: run.recheck_ids ?? [],
					materialNames: run.inputs.filter((input) => input.name.startsWith(MATERIAL_INPUT)).map((input) => input.name.slice(MATERIAL_INPUT.length))
				});
				case "research": return validateContract("research", doc, {
					goalId: run.goal_id,
					reviewTargets: []
				});
				case "outline": return validateOutline(doc);
				case "write": return validateVariants(doc, run.goal_id, { baseDraft: run.base_draft === true });
				case "fact-check": return validateFactCheck(doc, {
					targets,
					variantIds: run.variant_ids
				});
				case "review": {
					const writer = run.review_targets[0];
					const entries = run.feedback_entries ?? [];
					const variants = writer ? variantsOf(readCandidateJson(frozenDir(project, writer.run_id), draftStep("write").required[0] ?? "")) : [];
					return validateDraftReview(doc, {
						targets,
						variantIds: run.variant_ids,
						barIds: run.bar_ids,
						...run.reader_value === true && writer ? { reader: { variants } } : {},
						...run.base_draft === true ? { baseDraft: true } : {},
						...entries.length > 0 && writer ? { feedback: {
							entries,
							variants
						} } : {},
						...(run.reframe_terms ?? []).length > 0 ? { reframe: run.reframe_terms } : {}
					});
				}
				case "rewrite": return validateScript(doc, run.goal_id);
				case "align": return validateAlignment(doc, run.goal_id);
			}
		},
		environment: () => []
	};
}
/** How a material file is named among a packet's inputs. */
const MATERIAL_INPUT = "material/";
/**
* The material of a round as text, for looking quotes up in. Each copy is
* hashed again first: a quote is only looked up in the bytes the round is
* written from.
*/
function materialTexts(asm, which = "all") {
	return (which === "all" ? asm.material : beforeFill(asm)).map((item) => {
		if (hashFile(item.file) !== item.sha256) throw conflict("material_changed", `The host's copy of material "${item.name}" changed while the round was being written, so quotes cannot be checked against it. Nothing was recorded. Run \`bungo draft --story ${asm.story.id}\` again.`);
		return {
			name: item.name,
			text: fs.readFileSync(item.file, "utf8"),
			kind: item.kind
		};
	});
}
/**
* The material a round starts from: everything but what its own fill step
* fetched. The brief and the fill step are given this, so a round that is run
* again finds them as they were; what an earlier round fetched is part of it.
*/
function beforeFill(asm) {
	return asm.material.filter((item) => item.fetched_round !== asm.round);
}
/**
* The brief as its step made it, before anything was fetched: the reader card
* as the agent wrote it, and its claims after the host looked every cited
* passage up in its own copy of the material the round started from.
*/
function firstBrief(asm, held) {
	const done = held.get("brief");
	if (!done) return null;
	const doc = readCandidateJson(done.frozen, BRIEF_FILE);
	return {
		reader: readerOf(doc),
		claims: checkBrief(claimsOf(doc), materialTexts(asm, "before-fill"))
	};
}
/**
* The brief of the round as the writer and the reviewer are given it. When
* the gaps that got passages were checked again, each takes that answer,
* looked up by the host in its own copy of the material, the fetched file
* included. A re-check that did not come back changes nothing: a gap stays a gap.
*/
function heldBrief(asm, held) {
	const first = firstBrief(asm, held);
	const again = held.get("recheck");
	const fetched = asm.fetched?.material;
	if (!first || !again || !fetched) return first;
	return {
		reader: first.reader,
		claims: applyRecheck(first.claims, readCandidateJson(again.frozen, RECHECK_FILE), materialTexts(asm), fetched.name)
	};
}
/** The steps that are handed the brief: the ones that plan, write or judge the copy. */
const BRIEF_READERS = [
	"outline",
	"write",
	"review",
	"rewrite",
	"align"
];
/** The steps a person's pick of technique principles reaches: the writer and the reviewer of the copy. */
const TECHNIQUE_STEPS = [
	"write",
	"review",
	"rewrite",
	"align"
];
/** What the fill step of a round handed in, checked by the host against the copies of the sources it saved. */
function checkedFill(done, asked) {
	const doc = readCandidateJson(done.frozen, FILL_FILE);
	const names = snapshotNames();
	return checkFill(doc, scanDir(done.frozen).filter((entry) => entry.type === "file" && names.includes(entry.path)).map((entry) => ({
		name: entry.path,
		text: fs.readFileSync(path.join(done.frozen, entry.path), "utf8"),
		sha256: entry.sha256
	})), asked);
}
/** Whether a round is a rewrite of a base draft the person attached (D-24). */
function hasBaseDraft(asm) {
	return asm.material.some((m) => m.kind === BASE_DRAFT_KIND);
}
/** Everything one step of a round is given. Nothing is written here. */
function planStep(asm, step, held) {
	const inputs = [];
	const texts = [];
	const copies = [];
	const addText = (name, to, value) => {
		const text = `${JSON.stringify(value, null, 2)}\n`;
		texts.push({
			to,
			text
		});
		inputs.push({
			name,
			path: to,
			sha256: sha256(text)
		});
	};
	const addDir = (label, dir) => {
		for (const entry of scanDir(dir)) {
			if (entry.type !== "file" || entry.path === "result.json") continue;
			const to = `packet/inputs/${label}/${entry.path}`;
			copies.push({
				from: path.join(dir, ...entry.path.split("/")),
				to
			});
			inputs.push({
				name: `${label}/${entry.path}`,
				path: to,
				sha256: entry.sha256
			});
		}
	};
	addText("goal", "packet/inputs/goal.json", asm.goal);
	const material = [];
	const early = step.def.id === "brief" || step.def.id === "fill";
	for (const item of early ? beforeFill(asm) : asm.material) {
		const to = `packet/inputs/${MATERIAL_INPUT}${item.name}`;
		copies.push({
			from: item.file,
			to
		});
		inputs.push({
			name: `${MATERIAL_INPUT}${item.name}`,
			path: to,
			sha256: item.sha256
		});
		material.push({
			input: `${MATERIAL_INPUT}${item.name}`,
			kind: item.kind
		});
	}
	let rewrite;
	if (asm.rewrite) {
		if (step.def.id === "rewrite" || step.def.id === "align") addText("rewrite-base", "packet/inputs/rewrite-base.json", {
			schema: "bungo-rewrite-base/v1",
			draft: asm.rewrite.base.draft,
			variant: asm.rewrite.base.variant,
			text: asm.rewrite.base.text,
			...asm.rewrite.previous ? { rewrite: asm.rewrite.previous.id } : {}
		});
		if (asm.rewrite.previous && (step.def.id === "brief" || step.def.id === "rewrite" || step.def.id === "align")) addText("previous-script", "packet/inputs/previous-script.json", {
			schema: "bungo-script/v1",
			goal_ref: asm.rewrite.previous.script.goal_ref,
			scenes: asm.rewrite.previous.script.scenes
		});
		rewrite = {
			style: asm.rewrite.style,
			align_to: asm.rewrite.align_to,
			base: {
				input: "rewrite-base",
				draft: asm.rewrite.base.draft,
				variant: asm.rewrite.base.variant
			},
			...asm.rewrite.previous ? {
				from_rewrite: asm.rewrite.previous.id,
				previous_script: "previous-script"
			} : {}
		};
	}
	let given;
	const made = step.def.id === "recheck" ? firstBrief(asm, held) : BRIEF_READERS.includes(step.def.id) ? heldBrief(asm, held) : null;
	if (made) {
		addText("brief", "packet/inputs/brief.json", briefView(made, asm.round));
		given = {
			input: "brief",
			reader: made.reader,
			claims: made.claims
		};
	}
	let fill;
	if (step.def.id === "fill") {
		const gaps = gapsToFill(firstBrief(asm, held)?.claims ?? []).slice(0, asm.fill?.max_gaps ?? 0);
		addText("gaps", "packet/inputs/gaps.json", {
			schema: "bungo-gaps/v1",
			round: asm.round,
			note: "What the brief of this round found named in the material and not explained, after the host looked every cited passage up. Fetch for these and for nothing else.",
			gaps
		});
		fill = {
			input: "gaps",
			gaps
		};
	}
	const fetchedNow = asm.fetched;
	const fetchedInput = fetchedNow?.material ? `${MATERIAL_INPUT}${fetchedNow.material.name}` : null;
	let recheck;
	let fetched;
	if (fetchedNow && (step.def.id === "recheck" || BRIEF_READERS.includes(step.def.id))) {
		addText("fill", "packet/inputs/fill.json", fillView(fetchedNow, asm.round, fetchedInput));
		const filled = fetchedNow.gaps.filter((gap) => gap.status === "filled");
		if (step.def.id === "recheck" && fetchedInput !== null) {
			const before = made?.claims ?? [];
			recheck = {
				input: "fill",
				material: fetchedInput,
				gaps: filled.map((gap) => {
					const claim = before.find((c) => c.id === gap.id);
					return {
						id: gap.id,
						claim: gap.claim,
						who: gap.who,
						missing: claim ? gapReason(claim) : "",
						passages: gap.passages.length
					};
				})
			};
		} else if (step.def.id !== "recheck") fetched = {
			input: "fill",
			material: fetchedInput,
			filled: filled.map((gap) => gap.id),
			unfilled: fetchedNow.gaps.filter((gap) => gap.status === "unfilled").map((gap) => ({
				id: gap.id,
				why: gap.why ?? "other"
			}))
		};
	}
	for (const earlier of STEP_READS[step.def.id]) {
		const done = held.get(earlier);
		if (done) addDir(earlier, done.frozen);
	}
	const standard = asm.standard ? standardView(asm.standard) : null;
	if (standard && (step.def.id === "write" || step.def.id === "review")) addText("standard", "packet/inputs/standard.json", standard);
	let reaction;
	const said = asm.loop.reaction;
	const previous = asm.loop.latest;
	const rwReaction = asm.rewrite?.reaction ?? null;
	if (said && previous && step.def.id === "brief" && !rwReaction) {
		addText("reaction", "packet/inputs/reaction.json", rewriteBrief(said));
		const wrote = previous.runs.find((ref) => ref.step === "write");
		if (wrote) addDir("previous/write", path.join(asm.project.root, ...wrote.evidence.split("/"), "candidate"));
		if (previous.reader) addText("previous/brief", "packet/inputs/previous/brief.json", briefView({
			reader: previous.reader,
			claims: previous.material_check ?? []
		}, previous.round));
		reaction = {
			input: "reaction",
			words: said.words,
			direction: said.direction.from === "none" ? null : directionLabel(said.direction),
			previous: "previous",
			...said.source.kind === "replay" ? { replayed_from: said.source.said_at } : {},
			...previous.reader ? { brief: "previous/brief" } : {}
		};
	}
	if (said && previous && (step.def.id === "write" || step.def.id === "review")) {
		addText("reaction", "packet/inputs/reaction.json", rewriteBrief(said));
		for (const ref of previous.runs) {
			if (ref.step === "research" || ref.step === "outline" || ref.step === "brief") continue;
			addDir(`previous/${ref.step}`, path.join(asm.project.root, ...ref.evidence.split("/"), "candidate"));
		}
		reaction = {
			input: "reaction",
			words: said.words,
			direction: said.direction.from === "none" ? null : directionLabel(said.direction),
			previous: "previous",
			...said.source.kind === "replay" ? { replayed_from: said.source.said_at } : {}
		};
	}
	if (rwReaction && asm.rewrite?.previous && (step.def.id === "brief" || step.def.id === "rewrite" || step.def.id === "align")) {
		addText("reaction", "packet/inputs/reaction.json", rewriteBrief(rwReaction));
		addDir("previous/rewrite", asm.rewrite.previous.evidence);
		reaction = {
			input: "reaction",
			words: rwReaction.words,
			direction: rwReaction.direction.from === "none" ? null : directionLabel(rwReaction.direction),
			previous: "previous"
		};
	}
	let feedback;
	const record = asm.feedback;
	if (record && record.entries.length > 0 && (step.def.id === "write" || step.def.id === "review")) {
		const entries = feedbackBrief(record);
		addText("feedback", "packet/inputs/feedback.json", entries);
		feedback = {
			input: "feedback",
			status: entries.status,
			...entries.replayed_from !== void 0 ? { replayed_from: entries.replayed_from } : {},
			entries: entries.entries
		};
	}
	let techniques;
	if (asm.techniques && TECHNIQUE_STEPS.includes(step.def.id)) {
		addText("techniques", "packet/inputs/techniques.json", {
			schema: "bungo-technique-pick/v1",
			note: "Technique principles the person picked for the effects below. Their skills are listed with the principle skills. Use each only where the material holds what it needs.",
			choice: asm.techniques.choice,
			effects: asm.techniques.effects,
			picked: asm.techniques.picked
		});
		techniques = asm.techniques;
	}
	let reframe;
	if (asm.reframe && (step.def.id === "write" || step.def.id === "review")) {
		addText("reframe", "packet/inputs/reframe.json", {
			schema: "bungo-reframe-terms/v1",
			note: "Terms the person confirmed for how the piece should feel, each next to the span of their own words it names. Their words come first; a term is a name for them they agreed to. origin new: not in bungo's term bank.",
			records: asm.reframe.records,
			terms: asm.reframe.packet.terms
		});
		reframe = asm.reframe.packet;
	}
	let seeds;
	if (asm.seeds.length > 0 && step.def.id === "write") {
		addText("seeds", "packet/inputs/seeds.json", {
			schema: "bungo-seeds/v1",
			note: "How the person read the material of other pieces, as they confirmed it. Each is about its own piece, not this one.",
			seeds: asm.seeds
		});
		seeds = {
			input: "seeds",
			from: asm.seeds.map((seed) => ({
				story: seed.story,
				because: seed.because
			}))
		};
	}
	const written = held.get("write") ?? held.get("rewrite");
	const reads = step.def.kind === "review" && written !== void 0;
	const reviewTargets = reads ? [{
		role: written.run.role,
		attempt_id: attemptId(written.run),
		tree_sha256: written.run.tree_sha256,
		run_id: written.run.run_id
	}] : [];
	const variants = reads && (step.def.id === "review" || step.def.id === "fact-check") ? variantsOf(readCandidateJson(written.frozen, draftStep("write").required[0] ?? "")) : [];
	const variantIds = variants.map((v) => v.id);
	const base = reads && step.def.id === "review" ? materialTexts(asm).find((m) => m.kind === BASE_DRAFT_KIND) : void 0;
	const baseChanges = base ? checkBaseChanges(variants, base.text) : void 0;
	const digest = digestJson({
		step: step.def.id,
		round: asm.round,
		inputs: inputs.map((i) => ({
			name: i.name,
			sha256: i.sha256
		})),
		composition: step.composition.sha256,
		route: step.route,
		topic: asm.topic,
		genre: packetGenre(asm.genre),
		review_targets: reviewTargets.map(stripRun)
	});
	return {
		...given ? { brief: given } : {},
		inputs,
		texts,
		copies,
		reviewTargets,
		variantIds,
		material,
		...reaction ? { reaction } : {},
		...feedback ? { feedback } : {},
		...seeds ? { seeds } : {},
		...fill ? { fill } : {},
		...recheck ? { recheck } : {},
		...fetched ? { fetched } : {},
		...techniques ? { techniques } : {},
		...reframe ? { reframe } : {},
		...baseChanges ? { baseChanges } : {},
		...rewrite ? { rewrite } : {},
		sha256: digest
	};
}
function firstMessageFor(identity) {
	return `Read packet/prompt.md in this directory and do exactly what it says. This is attempt ${attemptId(identity)}.`;
}
/** Build the packet, the prompt and the argv of one step. Nothing is written. */
function buildStep(deps, asm, step, plan, attempt, rejectedBefore = []) {
	const now = deps.now().toISOString();
	const runId = `${now.slice(0, 10).replaceAll("-", "")}-draft-${step.def.id}-${deps.randomHex(8)}`;
	const nonce = deps.randomHex(32);
	const candidateDir = candidateRel(asm.round, attempt);
	const view = asm.standard ? standardView(asm.standard) : null;
	const draft = {
		round: asm.round,
		step: step.def.id,
		rounds: {
			used: asm.round,
			max: asm.cap.max_rounds
		},
		...draftBounds(),
		modules: asm.modules.switches,
		material: plan.material,
		...plan.reaction ? { reaction: plan.reaction } : {},
		...plan.feedback ? { feedback: plan.feedback } : {},
		...plan.seeds ? { seeds: plan.seeds } : {},
		...plan.brief ? { brief: plan.brief } : {},
		...plan.fill ? { fill: {
			...plan.fill,
			today: now.slice(0, 10)
		} } : {},
		...plan.recheck ? { recheck: plan.recheck } : {},
		...plan.fetched ? { fetched: plan.fetched } : {},
		...plan.techniques ? { techniques: plan.techniques } : {},
		...plan.reframe ? { reframe: plan.reframe } : {},
		...plan.baseChanges ? { base_changes: plan.baseChanges } : {},
		...plan.rewrite ? { rewrite: plan.rewrite } : {},
		...rejectedBefore.length > 0 ? { rejected_before: [...rejectedBefore] } : {}
	};
	const { packet, package_sha256 } = buildDraftPacket({
		runId,
		round: asm.round,
		attempt,
		nonce,
		story: asm.story.id,
		step: step.def,
		expectedRevision: asm.story.revision,
		route: step.route,
		hardRules: step.def.id === "write" ? [...step.composition.hard_rules, EXPLAIN_OR_LEAVE_OUT] : step.composition.hard_rules,
		skills: step.skills,
		goal: {
			id: asm.goal.id,
			answers: asm.goal.answers,
			recorded_at: asm.goal.recorded_at
		},
		topic: asm.topic,
		genre: packetGenre(asm.genre),
		draft,
		inputs: plan.inputs,
		reviewTargets: plan.reviewTargets.map(stripRun),
		candidateDir,
		...view && asm.standard ? { standard: {
			view,
			sha256: standardDigest(asm.standard),
			input: "standard"
		} } : {}
	});
	return {
		runId,
		nonce,
		candidateDir,
		packet,
		package_sha256,
		prompt: renderPrompt(packet, step.def.id === "review" ? draftReviewShape({
			bars: view !== null,
			feedback: plan.feedback?.entries ?? [],
			reader: plan.brief !== void 0,
			baseDraft: hasBaseDraft(asm),
			reframe: plan.reframe?.terms ?? []
		}) : step.def.id === "write" && hasBaseDraft(asm) ? WRITE_SHAPE_WITH_BASE : step.def.shape),
		argv: adapterFor(step.route.kind).buildArgv({
			model: step.route.model,
			effort: step.route.effort,
			permissionMode: resolvePermissionMode(step.route.permission_mode),
			permissions: {
				sandbox: "agent-default",
				network: step.def.network
			},
			firstMessage: firstMessageFor({
				run_id: runId,
				round: asm.round,
				attempt
			}),
			cwd: runDirOf(asm.project, runId)
		})
	};
}
/** Thrown when a step of a round could not be finished; the round stays open and can be run again. */
function stepFailed(code, lines, details) {
	return checkFailed(code, lines.join("\n"), details);
}
/**
* A run that is still in flight, made sure of. When its start was never
* confirmed, its terminal is looked for by label before anything is decided:
* found, the run goes on; not found, it never started.
*/
async function reconcileInFlight(deps, project, hc, found) {
	if (!found || found.terminal.address !== void 0) return found;
	const terminal = (await retryUnavailable(() => hc.list({ bungo_attempt: attemptId(found) }), deps, watchOptions(project).pollMs))[0];
	if (terminal) return saveRun(project, {
		...found,
		terminal: {
			...found.terminal,
			address: terminal.address
		}
	}, "dispatched", `reconciled: found terminal ${terminal.address} by label`, deps.now().toISOString());
	saveRun(project, found, "failed", "reconciled: hc has no terminal for this attempt; it never started", deps.now().toISOString());
	return null;
}
/** A run whose inputs changed since it was started: its result would be about something else, so it is ended. */
async function endStaleRun(deps, project, hc, run, talk) {
	if (run.terminal.address !== void 0) await endTerminal(deps, project, hc, run.terminal.address);
	saveRun(project, run, "failed", "what the step is given changed since this run was started; its terminal was ended", deps.now().toISOString());
	say(deps, `${talk.tag}: run ${run.run_id} was started from other inputs; ended it`);
}
/** Start a prepared run and make sure the agent is at work, or fail with what is on its screen. */
async function launchChecked(deps, project, hc, prepared, talk) {
	say(deps, `${talk.tag}: starting ${routeText(prepared.route)}, attempt ${prepared.attempt}`);
	const run = await launchRun(deps, project, hc, prepared);
	for (const warning of run.warnings) if (!prepared.warnings.includes(warning)) say(deps, `${talk.tag}: warning: ${warning}`);
	if (run.state === "delivery_uncertain") throw notReady("delivery_uncertain", `The connection to hc dropped while the ${talk.what} was starting. It may or may not be running. Run \`${talk.again}\` again: it looks for the terminal before it starts anything.`, { run_id: run.run_id });
	if (run.state !== "dispatched") throw stepFailed(run.start_prompt !== void 0 ? "agent_trust_prompt" : "agent_not_started", [
		`The ${talk.what} did not start, so bungo is not waiting for it.`,
		...notStartedLines(run),
		`Fix the cause and run \`${talk.again}\` again; ${talk.kept}.`
	], {
		run_id: run.run_id,
		agent: run.route.kind,
		screen: run.start_screen ?? [],
		...run.start_prompt !== void 0 ? { prompt: run.start_prompt } : {}
	});
	say(deps, `${talk.tag}: at work in terminal ${run.terminal.address}${run.terminal.trust_confirmed === true ? " (confirmed its folder-trust dialog for this run dir)" : ""}`);
	return run;
}
/**
* Wait for a run that is at work, then check what it left exactly as
* `collect` does and freeze it. Returns the held run, or fails with what a
* person needs to know; the run can always be picked up again.
*/
async function awaitHeld(deps, project, hc, started, talk, spec) {
	let run = started;
	const watch = watchOptions(project);
	const address = run.terminal.address;
	const waited = await waitForResult(hc, {
		address,
		runId: run.run_id,
		candidateDir: path.join(run.run_dir, ...run.candidate_dir.split("/"))
	}, deps, {
		timeoutMs: watch.waitTimeoutMs,
		pollMs: watch.pollMs,
		onWaiting: (ms) => say(deps, `${talk.tag}: still at work (${Math.round(ms / 6e4)} min)`)
	});
	if (waited.outcome === "timeout") throw notReady("still_working", `The ${talk.what} is still working after ${Math.round(watch.waitTimeoutMs / 6e4)} minutes (run ${run.run_id}, terminal ${address}). It was left running. Run \`${talk.again}\` again to keep waiting for it. To give up on it instead, end its terminal (\`hc kill ${address}\`) and run the same command again: a new attempt is started.`, { run_id: run.run_id });
	if (waited.outcome === "stopped_without_result") {
		const screen = screenTail(await hc.read(address, 0).then((r) => r.text, () => ""));
		await endTerminal(deps, project, hc, address);
		run = saveRun(project, {
			...run,
			start_screen: screen
		}, "failed", `the agent stopped (${waited.terminal?.status ?? "no status"}) without a result file for this attempt; its terminal ${address} was ended`, deps.now().toISOString());
		throw stepFailed("no_result", [
			`The ${talk.what} stopped without a result (run ${run.run_id}); its terminal was ended.`,
			...screen.length > 0 ? ["What was on the agent's screen:", ...screen.map((line) => `  | ${line}`)] : [],
			`Run \`${talk.again}\` again for another attempt; ${talk.kept}.`
		], {
			run_id: run.run_id,
			screen
		});
	}
	if (waited.outcome === "ended_without_result") {
		run = saveRun(project, run, "failed", `terminal ended (${waited.terminal?.state ?? "gone"}) without a result file for this attempt`, deps.now().toISOString());
		throw stepFailed("no_result", [`The ${talk.what} ended without a result (run ${run.run_id}).`, `Run \`${talk.again}\` again for another attempt; ${talk.kept}.`]);
	}
	const checked = verifyAndFreeze(deps, project, run, spec);
	if (hcConfig(project).keep_terminals !== true) await endTerminal(deps, project, hc, address);
	if (checked.problems.length > 0) throw stepFailed(talk.rejected, [
		`What the ${talk.what} handed in was rejected (run ${run.run_id}):`,
		...checked.problems.map((p) => `  - ${p}`),
		`Run \`${talk.again}\` again for another attempt; ${talk.kept}.`
	], checked.problems);
	say(deps, `${talk.tag}: done, verified and held (tree ${checked.tree.slice(0, 12)})`);
	return {
		run: checked.run,
		frozen: checked.frozen
	};
}
/**
* Run one step of a round to a held, verified candidate: reuse a result that
* was already collected for the same inputs, pick up a run that is still in
* flight, or dispatch a new attempt and wait for it.
*/
async function runStep(deps, hc, asm, step, held) {
	const project = asm.project;
	const name = step.def.id;
	const talk = {
		tag: name,
		what: `${name} step`,
		again: asm.rewrite ? `bungo rewrite --story ${asm.story.id} --style ${asm.rewrite.style}${asm.rewrite.align_to ? ` --align-to ${asm.rewrite.align_to}` : ""}` : `bungo draft --story ${asm.story.id}`,
		kept: "steps that are already done are kept",
		rejected: "draft_step_rejected"
	};
	const plan = planStep(asm, step, held);
	const earlier = listDraftRuns(project, asm.story.id).filter((r) => r.round === asm.round && r.step === name && (asm.rewrite ? r.rewrite_id === asm.rewrite.id : r.rewrite_id === void 0));
	const reusable = earlier.findLast((r) => r.state === "held" && r.tree_sha256 !== void 0 && r.inputs_sha256 === plan.sha256);
	if (reusable) {
		const frozen = frozenDir(project, reusable.run_id);
		if (candidateDigest(scanDir(frozen)) === reusable.tree_sha256) {
			say(deps, `${name}: using the result already collected (run ${reusable.run_id})`);
			return {
				run: reusable,
				frozen
			};
		}
	}
	let run = await reconcileInFlight(deps, project, hc, earlier.findLast((r) => IN_FLIGHT.includes(r.state)) ?? null);
	if (run && run.inputs_sha256 !== plan.sha256) {
		await endStaleRun(deps, project, hc, run, talk);
		run = null;
	}
	if (run) say(deps, `${name}: picking up run ${run.run_id} (terminal ${run.terminal.address})`);
	else {
		const attempt = earlier.length + 1;
		const built = buildStep(deps, asm, step, plan, attempt, rejectedEarlier(earlier, plan.sha256));
		const warnings = [];
		const { runDir, discoverable, candidateBind } = prepareRunDir(deps, project, adapterFor(step.route.kind), {
			runId: built.runId,
			candidateDir: built.candidateDir,
			packet: built.packet,
			prompt: built.prompt,
			texts: plan.texts,
			copies: plan.copies,
			skills: step.skills,
			lock: asm.lock,
			sources: asm.sources
		}, warnings);
		const at = deps.now().toISOString();
		const identity = {
			run_id: built.runId,
			round: asm.round,
			attempt
		};
		const prepared = {
			schema: "bungo-draft-run/v1",
			run_id: built.runId,
			story: asm.story.id,
			step: name,
			stage: step.def.stage,
			role: step.def.role,
			round: asm.round,
			attempt,
			nonce: built.nonce,
			package_sha256: built.package_sha256,
			inputs_sha256: plan.sha256,
			state: "prepared",
			created_at: at,
			updated_at: at,
			run_dir: runDir,
			candidate_dir: built.candidateDir,
			route: built.packet.route,
			argv: built.argv,
			terminal: {
				name: terminalName(`draft-${name}`, built.runId, asm.round, attempt),
				labels: {
					...hcConfig(project).labels,
					bungo_run: built.runId,
					bungo_attempt: attemptId(identity),
					bungo_story: asm.story.id,
					bungo_stage: asm.rewrite ? "rewrite" : "draft",
					bungo_step: name,
					bungo_role: step.def.role
				}
			},
			skills: step.skills,
			inputs: built.packet.inputs,
			review_targets: plan.reviewTargets,
			goal_id: asm.goal.id,
			...name === "brief" ? { goal_answers: { ...asm.goal.answers } } : {},
			bar_ids: asm.standard && name === "review" ? asm.standard.bars.map((b) => b.id) : [],
			variant_ids: plan.variantIds,
			...name === "review" && plan.feedback ? { feedback_entries: plan.feedback.entries } : {},
			...name === "review" && plan.reframe ? { reframe_terms: plan.reframe.terms } : {},
			...name === "review" && plan.brief ? { reader_value: true } : {},
			...(name === "write" || name === "review") && hasBaseDraft(asm) ? { base_draft: true } : {},
			...asm.rewrite ? { rewrite_id: asm.rewrite.id } : {},
			...plan.fill ? { fill_gaps: plan.fill.gaps } : {},
			...plan.recheck ? { recheck_ids: plan.recheck.gaps.map((gap) => gap.id) } : {},
			discoverable,
			candidate_bind: candidateBind,
			warnings,
			history: [{
				at,
				state: "prepared",
				note: "intent saved before contacting hc"
			}]
		};
		writeJson(stateFile(project, built.runId), prepared);
		run = await launchChecked(deps, project, hc, prepared, talk);
	}
	return awaitHeld(deps, project, hc, run, talk, draftCollectSpec(project, run));
}
/** How many problems of earlier attempts the next one is shown. */
const MAX_REJECTED_SHOWN = 12;
/** How long one of them may be when it is shown: a problem may quote what the agent handed in. */
const MAX_REJECTED_LINE = 500;
/**
* What the host rejected in the earlier attempts at a step of this round for
* exactly these inputs: the validator's messages, most recent attempt first,
* each once, at most MAX_REJECTED_SHOWN of them, each cut to
* MAX_REJECTED_LINE characters. They are the host's own words; an attempt
* made for other inputs is about something else and is not shown.
*/
function rejectedEarlier(earlier, inputs) {
	const shown = [];
	for (const run of [...earlier].reverse()) {
		if (run.state !== "invalid" || run.inputs_sha256 !== inputs) continue;
		for (const problem of run.problems ?? []) {
			const line = problem.length > MAX_REJECTED_LINE ? `${problem.slice(0, 499)}…` : problem;
			const labelled = `attempt ${run.attempt}: ${line}`;
			if (!shown.some((s) => s.endsWith(`: ${line}`))) shown.push(labelled);
			if (shown.length >= MAX_REJECTED_SHOWN) return shown;
		}
	}
	return shown;
}
/**
* The attempts at one step of the fill module that count against the
* project's cap, for exactly what the step is given now: every run an agent
* took up that ended with nothing the host could use. A run that never
* started is not one: nothing was fetched and nothing was spent.
*/
function spentAttempts(asm, step, inputs) {
	return listDraftRuns(asm.project, asm.story.id).filter((r) => r.round === asm.round && r.step === step.def.id && r.inputs_sha256 === inputs && (r.state === "invalid" || r.state === "failed" && r.terminal.started_by !== void 0));
}
/**
* Run a step of the fill module under the project's cap on attempts
* (`fill.max_attempts`). An attempt whose result the host rejects, or that
* ends without one, is followed by another until the cap is reached; then
* null is returned and the round goes on without it. Nothing here stops a
* round: a gap nobody could fill stays a gap. What does stop it is what stops
* any step: an agent that cannot be started, or a lost connection.
*/
async function runCapped(deps, hc, asm, step, held) {
	const name = step.def.id;
	const max = asm.fill?.max_attempts ?? 0;
	const inputs = planStep(asm, step, held).sha256;
	const live = () => listDraftRuns(asm.project, asm.story.id).some((r) => r.round === asm.round && r.step === name && r.inputs_sha256 === inputs && (IN_FLIGHT.includes(r.state) || (r.state === "held" || r.state === "adopted") && r.tree_sha256 !== void 0));
	for (;;) {
		const spent = spentAttempts(asm, step, inputs).length;
		if (spent >= max && !live()) {
			say(deps, `${name}: ${spent} attempt(s) handed in nothing usable, which is all the project allows (fill.max_attempts = ${max}, ${asm.fill?.from ?? ""}); the round goes on without it`);
			return {
				done: null,
				attempts: spent
			};
		}
		try {
			return {
				done: await runStep(deps, hc, asm, step, held),
				attempts: spentAttempts(asm, step, inputs).length + 1
			};
		} catch (error) {
			if (!(error instanceof BungoError) || error.code !== "draft_step_rejected" && error.code !== "no_result") throw error;
			for (const line of error.message.split("\n").filter((l) => !l.startsWith("Run `"))) say(deps, `${name}: ${line}`);
		}
	}
}
/** Write the fetched material file into the story's evidence and attach it; a file already attached is left as it is. */
function attachFetched(deps, asm, done, text, outcomes) {
	const digest = sha256(text);
	const have = asm.material.find((m) => m.sha256 === digest && m.fetched_round === asm.round);
	if (have) return {
		name: have.name,
		sha256: digest
	};
	const project = asm.project;
	const base = fetchedName(asm.round);
	const rel = `${materialRel(asm.story.id)}/${digest.slice(0, 12)}-${base}`;
	const copy = path.join(project.root, ...rel.split("/"));
	writeFileAtomic(copy, text);
	if (hashFile(copy) !== digest) throw conflict("material_changed", `The fetched material "${base}" changed while it was written.`);
	const name = uniqueName(base, new Set(asm.material.map((m) => m.name)));
	const filled = outcomes.filter((o) => o.status === "filled");
	const sources = /* @__PURE__ */ new Map();
	for (const passage of filled.flatMap((o) => o.passages)) sources.set(passage.source.url, {
		url: passage.source.url,
		title: passage.source.title,
		retrieved_at: passage.source.retrieved_at,
		snapshot_sha256: passage.source.snapshot_sha256
	});
	const bytes = Buffer.byteLength(text, "utf8");
	const entry = {
		name,
		kind: FETCHED_KIND,
		sha256: digest,
		bytes,
		path: rel,
		from: `fill step of draft round ${asm.round} (run ${done.run.run_id})`,
		added_at: deps.now().toISOString(),
		fetched: {
			round: asm.round,
			run_id: done.run.run_id,
			attempt_id: attemptId(done.run),
			tree_sha256: done.run.tree_sha256,
			gaps: filled.map((o) => o.id),
			sources: [...sources.values()]
		}
	};
	const current = loadStory(project, asm.story.id);
	asm.story = updateStory(project, asm.story.id, current.revision, (story) => ({
		...story,
		material: [...story.material ?? [], entry]
	}));
	asm.material.push({
		name,
		kind: FETCHED_KIND,
		sha256: digest,
		bytes,
		file: copy,
		rel,
		from: entry.from,
		fetched_round: asm.round
	});
	return {
		name,
		sha256: digest
	};
}
/**
* The fill step of a round: when the brief found gaps, send an agent to the
* original sources for them, check every passage it hands in against the
* copy of the source it saved, and attach what held as material. Sets
* `asm.fetched`. Nobody is asked anything, and a gap that could not be
* filled stays a gap.
*/
async function fillStep(deps, hc, asm, step, held) {
	const caps = asm.fill;
	if (!caps) return;
	const gaps = gapsToFill(firstBrief(asm, held)?.claims ?? []);
	if (gaps.length === 0) {
		say(deps, "fill: the brief found no gap, so nothing is fetched");
		return;
	}
	const asked = gaps.slice(0, caps.max_gaps);
	const beyond = gaps.slice(caps.max_gaps);
	say(deps, `fill: sending an agent to the original sources for ${asked.length} gap(s)${beyond.length > 0 ? `; ${beyond.length} more are past what one fetch is given (fill.max_gaps = ${caps.max_gaps}) and stay gaps` : ""}`);
	const { done, attempts } = await runCapped(deps, hc, asm, step, held);
	const outcomes = done ? checkedFill(done, asked) : asked.map((gap) => unfetched(gap, "no_result", `${attempts} attempt(s) handed in nothing the host could use (fill.max_attempts = ${caps.max_attempts})`));
	outcomes.push(...beyond.map((gap) => unfetched(gap, "not_attempted", `past the ${caps.max_gaps} gap(s) one fetch is given (fill.max_gaps)`)));
	let material;
	if (done) {
		held.set("fill", done);
		const text = renderFetched({
			story: asm.story.id,
			round: asm.round,
			run_id: done.run.run_id
		}, outcomes);
		if (text !== null) material = attachFetched(deps, asm, done, text, outcomes);
	}
	asm.fetched = {
		state: done ? "fetched" : "nothing_usable",
		...done ? { run_id: done.run.run_id } : {},
		attempts,
		caps: {
			max_attempts: caps.max_attempts,
			max_gaps: caps.max_gaps
		},
		gaps: outcomes,
		...material ? { material } : {},
		recheck: material ? "nothing_usable" : "nothing_to_check"
	};
	for (const line of fillLines(asm.fetched, "now")) deps.progress(line);
}
/**
* The re-check of a round: the gaps that got passages are checked again by
* the brief's role, in its own run. Runs only when something was fetched.
*/
async function recheckStep(deps, hc, asm, step, held) {
	const fill = asm.fetched;
	if (!fill?.material) return;
	const { done } = await runCapped(deps, hc, asm, step, held);
	if (!done) return;
	held.set("recheck", done);
	asm.fetched = {
		...fill,
		recheck: "done"
	};
	const made = heldBrief(asm, held);
	if (made) for (const line of checkLines(made, { fill: asm.fetched })) deps.progress(line);
}
/** Read a recorded round from the evidence the host filed, refusing bytes that changed since. */
function readRound(project, record, story) {
	const read = (step) => {
		const ref = record.runs.find((r) => r.step === step);
		if (!ref) return null;
		const dir = [path.join(project.root, ...ref.evidence.split("/"), "candidate"), frozenDir(project, ref.run_id)].find((candidate) => candidateDigest(scanDir(candidate)) === ref.tree_sha256);
		if (dir === void 0) throw conflict("evidence_changed", `The evidence of the ${step} step of round ${record.round} (${ref.evidence}) no longer matches its recorded digest, and the host has no other copy of those bytes. It will not be used.`);
		return readCandidateJson(dir, draftStep(step).required[0] ?? "");
	};
	return {
		variants: variantsOf(read("write")),
		review: read("review"),
		factCheck: read("fact-check"),
		feedback: story.records.find((r) => r.type === "feedback" && r.id === record.feedback) ?? null,
		rhetoric: record.rhetoric_check ?? [],
		brief: record.reader ? {
			reader: record.reader,
			claims: record.material_check ?? []
		} : null,
		fill: record.fill ?? null,
		reframe: record.reframe?.terms ?? []
	};
}
function leftOutView(record) {
	const out = leftOut(record);
	if (!out) return null;
	const claims = record.material_check ?? [];
	return {
		round: record.round,
		draft: record.id,
		because: out.because,
		gaps: out.gaps.map((id) => {
			const claim = claims.find((c) => c.id === id);
			return {
				id,
				claim: claim?.claim ?? "",
				who: claim?.who ?? null,
				missing: claim ? gapReason(claim) : ""
			};
		})
	};
}
/**
* What a story's latest round left out, as `next` and `story show` give it.
* `left_out` is the current list: the latest round's, while that round is
* the one the person reads, has at the cap or accepted. Once the person has
* reacted and a new round is what comes next, that list is no longer an
* instruction for anyone: the next round gets a new brief from the material
* as it is then, and its writer leaves out only what that brief finds
* unexplained. The old list is then `previous_left_out`, history, with the
* material attached since (docs/design/bungo-design.md D-19).
*/
function leftOutNow(story, loop) {
	const view = loop.latest ? leftOutView(loop.latest) : null;
	if (!view || !loop.latest || loop.next !== "draft") return {
		left_out: view,
		previous_left_out: null
	};
	const since = loop.latest.recorded_at;
	return {
		left_out: null,
		previous_left_out: {
			...view,
			material_added_since: (story.material ?? []).filter((m) => m.added_at > since).map((m) => m.name)
		}
	};
}
/**
* An earlier round's list, said as what it is: what that round left out
* given the material it had, and not an order for the next writer.
*/
function leftOutHistoryLines(storyId, out, prefix = "") {
	return [
		`${prefix}History: round ${out.round} left out ${out.gaps.length} gap(s), given the material it had then. Not an instruction for the next round: its brief checks the material again as it is then, and its writer leaves out only what that brief still finds unexplained.`,
		...out.gaps.map((gap) => `${prefix}  - ${gap.id} ${gap.who !== null ? `${gap.who}: ` : ""}${brief(gap.claim, 160)}`),
		out.material_added_since.length > 0 ? `${prefix}  Material attached since round ${out.round}: ${out.material_added_since.join(", ")}.` : `${prefix}  No material was attached since round ${out.round}. To have one of these in the next round, attach material that explains it (bungo story add-material --story ${storyId} <file>)${out.because === "fill_off" ? ", or switch the fill module on in a rules layer (\"modules\": {\"fill\": true})" : ""} before you write it.`
	];
}
/**
* The gaps a round left out, said so that nobody can take the round for one
* where everything was fine: how many, which, why nothing filled them, and
* what the person or their agent can do.
*/
function leftOutLines(storyId, out, prefix = "") {
	const why = out.because === "fill_off" ? "the material names them and does not explain them, and nothing was fetched because the fill module is off" : "the material names them and does not explain them, and the fetch did not fill them";
	return [
		`${prefix}LEFT OUT: round ${out.round} dropped ${out.gaps.length} gap(s) without a source: ${why}. The writer was told to leave them out of every variant:`,
		...out.gaps.map((gap) => `${prefix}  ✗ ${gap.id} ${gap.who !== null ? `${gap.who}: ` : ""}${brief(gap.claim, 160)}`),
		`${prefix}  To have one in the piece, attach material that explains it (bungo story add-material --story ${storyId} <file>)${out.because === "fill_off" ? ", or switch the fill module on in a rules layer (\"modules\": {\"fill\": true}) so bungo fetches the sources" : ""}, then write the next round. If the piece does not need it, say so in your reaction (bungo feel --story ${storyId}).`
	];
}
function readerLines(made) {
	const reader = made.reader;
	return [
		"── Reader card (written by an agent from your goal and the material; not your words) ──",
		`Who reads it: ${reader.who}`,
		"Already knows:",
		...reader.knows.map((line) => `  - ${line}`),
		"Should walk away with:",
		...reader.takeaways.map((line, i) => `  ${i + 1}. ${line}`),
		`Rests on: ${reader.basis}`,
		"Nothing waits for you here. If the reader is someone else, say so when you say how the round reads; the next card is written from that."
	];
}
/** What the material explains and what it only names, with what the fill step did about each gap when it ran. */
function checkLines(made, note) {
	const gaps = made.claims.filter((c) => c.status === "gap");
	const explained = made.claims.filter((c) => c.status === "explained");
	const fill = typeof note.fill === "object" ? note.fill : null;
	const named = (claim) => `${claim.id} ${claim.who !== null ? `${claim.who}: ` : ""}${claim.claim}`;
	const lines = [fill ? "── Material check, after the fetch: what the material explains, and what it only names ──" : "── Material check: what the material explains, and what it only names ──"];
	if (made.claims.length === 0) lines.push("The brief lists no stance, claim or term the piece leans on.");
	if (gaps.length > 0) {
		lines.push(`GAPS, named but not explained: ${gaps.length} of ${made.claims.length}`);
		for (const claim of gaps) {
			lines.push(`  ✗ ${named(claim)}`, `      missing: ${gapReason(claim)}`, `      looked in: ${claim.looked_in.length > 0 ? claim.looked_in.join(", ") : "nothing: no material is attached"}`);
			if (claim.get !== void 0 && claim.get !== "") lines.push(`      to get: ${claim.get}`);
			const tried = fill?.gaps.find((gap) => gap.id === claim.id);
			if (tried && fill) lines.push(`      fetch: ${fetchOutcome(tried, fill)}`);
		}
		if (note.fill === "off") lines.push("Nothing was fetched for these: the fill module is off for this piece, and the writer is told to leave out what is only named. To have bungo send an agent to the original sources, switch it on in a rules layer (\"modules\": {\"fill\": true}). Or attach material that explains one yourself (bungo story add-material) and write another round.");
		else if (note.fill === "next") lines.push(`bungo now sends an agent to the original sources for ${Math.min(gaps.length, note.caps.max_gaps)} of these. Nothing waits for you: what it fetches is shown next, and what stays a gap the writer leaves out.`);
		else lines.push("These are still gaps after the fetch, and the writer is told to leave them out. To have one in the piece, attach material that explains it (bungo story add-material) and write another round.");
	} else if (made.claims.length > 0) lines.push("No gap: the material explains every claim listed.");
	if (explained.length > 0) {
		lines.push(`Explained in the material: ${explained.length}`);
		for (const claim of explained) lines.push(`  ✓ ${named(claim)}`, `      ${claim.material ?? ""}: "${brief(claim.quote ?? "", 200)}"`);
	}
	return lines;
}
/** What became of one gap in the fill step, in one line under the gap. */
function fetchOutcome(gap, fill) {
	if (gap.status === "filled") return fill.recheck === "done" ? `${gap.passages.length} passage(s) were fetched, and the re-check found they still do not explain it` : `${gap.passages.length} passage(s) were fetched; no re-check of them came back, so it stays a gap`;
	return `${UNFILLED_TEXT[gap.why ?? "other"]}${gap.note !== void 0 && gap.note !== "" ? `: ${gap.note}` : ""}`;
}
/** The reader card and the material check together, as a round shows them. */
function briefLines(made, note) {
	const fill = typeof note.fill === "object" ? note.fill : null;
	return [
		...readerLines(made),
		...fill ? fillLines(fill) : [],
		...checkLines(made, note)
	];
}
/**
* What the fill step fetched, gap by gap: the source, where in it, and the
* passage; then what stayed unfilled and why, and what the host rejected.
*/
function fillLines(fill, when = "after") {
	const filled = fill.gaps.filter((gap) => gap.status === "filled");
	const unfilled = fill.gaps.filter((gap) => gap.status === "unfilled");
	const rejected = fill.gaps.flatMap((gap) => gap.rejected.map((r) => ({
		gap: gap.id,
		...r
	})));
	const named = (gap) => `${gap.id} ${gap.who !== null ? `${gap.who}: ` : ""}${gap.claim}`;
	const lines = ["── Fetched for the gaps (by an agent, from the original sources; bungo found each passage in the copy of the source the agent saved, and did not open the sources itself) ──"];
	if (fill.state === "nothing_usable") lines.push(`No fetch handed in a result the host could use in ${fill.attempts} attempt(s), which is all the project allows (fill.max_attempts = ${fill.caps.max_attempts}). Every gap stays a gap. To try again, raise fill.max_attempts in a rules layer and run the command again.`);
	if (filled.length > 0) {
		lines.push(`Filled: ${filled.length} of ${fill.gaps.length} gap(s)`);
		for (const gap of filled) {
			lines.push(`  ✓ ${named(gap)}`);
			for (const passage of gap.passages) lines.push(`      source: ${passage.source.title}`, `      address: ${passage.source.url}`, `      ${passage.source.kind === "recording" ? "at" : "where"}: ${passage.where}  ·  fetched ${passage.source.retrieved_at}`, `      "${brief(passage.quote, 300)}"`);
		}
	}
	if (unfilled.length > 0) {
		lines.push(`Not filled: ${unfilled.length} of ${fill.gaps.length} gap(s)`);
		for (const gap of unfilled) lines.push(`  ✗ ${named(gap)}`, `      ${UNFILLED_TEXT[gap.why ?? "other"]}${gap.note !== void 0 && gap.note !== "" ? `: ${gap.note}` : ""}`);
	}
	if (rejected.length > 0) {
		lines.push(`Rejected by bungo: ${rejected.length} passage(s)`);
		for (const passage of rejected) lines.push(`  ✗ ${passage.gap}: "${brief(passage.quote, 160)}"`, `      ${PASSAGE_PROBLEM_TEXT[passage.why]} (${passage.snapshot}, ${passage.url})`);
	}
	if (fill.material) lines.push(`Attached to the story as material: ${fill.material.name} (kind ${FETCHED_KIND}), with the address of every source.`);
	if (fill.material && when === "now") lines.push("Next, the gaps that got passages are checked again, by another role in a run of its own. Nothing waits for you.");
	else if (fill.material && fill.recheck === "nothing_usable") lines.push("No re-check of the fetched passages came back, so no gap is marked explained from them. They are attached as material all the same.");
	return lines;
}
/** What the reviewer says each paragraph gives the reader, with the rejected terms first and plain to see. */
function readerValueLines(content) {
	const said = readerValueOf(content.review);
	if (said.length === 0) return [];
	const rejected = said.flatMap((item) => item.rejected.map((term) => ({
		variant: item.variant,
		...term
	})));
	const lines = ["── Reader value: what the reader on the card gains, paragraph by paragraph ──"];
	if (rejected.length > 0) {
		lines.push(`REJECTED, used without an explanation the reader can follow: ${rejected.length}`);
		for (const term of rejected) lines.push(`  ✗ ${term.variant}: "${term.term}" (${TERM_PROBLEM_TEXT[term.why]}), in the paragraph "${brief(term.starts, 60)}"`, `      ${term.note}`);
	} else lines.push("No term, name or stance was rejected as unexplained.");
	for (const item of said) {
		const count = (gain) => item.paragraphs.filter((p) => p.gain === gain).length;
		lines.push(`${item.variant}: ${item.paragraphs.length} paragraph(s): ${count("yes")} give the reader something, ${count("partly")} partly, ${count("no")} nothing`);
		for (const paragraph of item.paragraphs) lines.push(`  [${paragraph.gain}] "${brief(paragraph.starts, 60)}": ${paragraph.note}`);
	}
	return lines;
}
/** What the reviewer says about each entry of the person's feedback, variant by variant. */
function feedbackAnswerLines(content) {
	const feedback = content.feedback;
	const said = reviewFeedbackOf(content.review);
	if (!feedback || feedback.entries.length === 0 || said.length === 0) return [];
	const lines = [feedback.status === "confirmed" ? "── Your feedback, entry by entry: did each variant answer it? ──" : `── The replayed feedback, entry by entry (${feedback.source.kind === "replay" ? replayMark(feedback.source) : "not confirmed"}) ──`];
	for (const entry of feedback.entries) {
		lines.push(`${FIELD_TEXT[entry.field].label}: ${brief(entry.text, 160)}`);
		for (const variant of said.find((item) => item.entry === entry.id)?.variants ?? []) lines.push(`  ${variant.id} ${variant.answered}: ${variant.note}`);
	}
	return lines;
}
/** The rhetorical lines of a round, with the rejected ones first and plain to see. */
function rhetoricLines(content) {
	if (!(content.feedback ? anchoredEntries(feedbackBrief(content.feedback).entries).length > 0 : false)) return [];
	const rejected = content.rhetoric.filter((line) => line.status === "rejected");
	const traced = content.rhetoric.filter((line) => line.status === "traced");
	const lines = ["── Rhetoric check: every rhetorical line needs a real quote in the material ──"];
	if (content.rhetoric.length === 0) lines.push("The reviewer reported no rhetorical line in any variant.");
	if (rejected.length > 0) {
		lines.push(`REJECTED, no source quote: ${rejected.length} line(s)`);
		for (const line of rejected) lines.push(`  ✗ ${line.variant}: "${line.line}"`, `      ${anchorReason(line)}`);
	}
	if (traced.length > 0) {
		lines.push(`Traced to the material: ${traced.length} line(s)`);
		for (const line of traced) lines.push(`  ✓ ${line.variant}: "${line.line}"`, `      ${line.material ?? ""}: "${line.quote ?? ""}"`);
	}
	return lines;
}
function directionLines(directions) {
	return directions.map((d, i) => `  ${i + 1}. ${d.label}: ${d.change}`);
}
/** What a variant says it removed or rewrote of the base draft, in the writer's words (D-24). */
function baseChangeLines(variant) {
	const changes = variant.changes_from_base;
	if (changes === void 0) return [];
	if (changes.length === 0) return ["  The writer says this variant kept every passage of the base draft.", ""];
	return [
		`  What this variant removed or rewrote of the base draft, as the writer lists it (${changes.length}):`,
		...changes.map((c) => `  - ${c.change}: "${c.passage}" — ${c.why}`),
		""
	];
}
/** A round as the person reads it: the variants, then the reviewer's short notes. */
function roundLines(content, standardTitle) {
	const lines = [];
	if (content.brief) lines.push(...briefLines(content.brief, { fill: content.fill ?? "off" }), "");
	for (const variant of content.variants) {
		lines.push(`── Variant ${variant.id}: ${variant.approach} ──`, variant.text.trimEnd(), "");
		lines.push(...baseChangeLines(variant));
	}
	const review = content.review;
	lines.push("── Reviewer's notes (an independent run; it wrote none of the above) ──");
	lines.push(`Principles for this genre (${review.principles.fit}): ${review.principles.notes}`);
	lines.push(`Content for the goal (${review.goal.fit}): ${review.goal.notes}`);
	for (const note of review.variants) lines.push(`  ${note.id}: ${note.notes}`);
	if (review.base_draft && review.base_draft.length > 0) {
		lines.push("What each variant kept and dropped of the base draft:");
		for (const note of review.base_draft) lines.push(`  ${note.variant}: ${note.notes}`);
	}
	if (review.bars && review.bars.length > 0) {
		lines.push(`Against the standard${standardTitle !== null ? ` "${standardTitle}"` : ""}:`);
		for (const bar of review.bars) lines.push(`  ${bar.bar}: ${bar.notes}`);
	}
	if (content.factCheck) {
		const claims = content.factCheck.claims;
		const open = claims.filter((c) => c.status !== "supported");
		lines.push(`Fact check: ${claims.length} claim(s) checked, ${open.length} without a supporting source.`);
		for (const claim of open) lines.push(`  ${claim.variant} (${claim.status}): ${claim.sentence}${claim.note !== void 0 && claim.note !== "" ? ` — ${claim.note}` : ""}`);
	}
	lines.push(...readerValueLines(content), ...feedbackAnswerLines(content), ...rhetoricLines(content), ...reframeAnswerLines(content));
	lines.push("Directions the next round could take:", ...directionLines(review.directions));
	return lines;
}
/** The technique principles a round's writer and reviewer were given, by title, when the person had picked any. */
function roundTechniqueLines(story, record) {
	if (!record.techniques) return [];
	const choice = story.records.find((r) => r.type === "technique-choice" && r.id === record.techniques?.choice);
	const titles = record.techniques.skills.map((skill) => choice?.picked.find((p) => p.skill === skill)?.title ?? skill);
	return [`Technique principles the person picked, given to this round's writer and reviewer (${record.techniques.choice}): ${titles.join("; ")}.`];
}
function compoundingLine(project, layers) {
	const status = principlesUpdate(reactionsSinceUpdate(loadSetup(project).voiceLog, loadPrinciplesUpdates(project)).length, compoundingThreshold(layers));
	if (status.due) return `Voice log: ${status.reactions} reaction(s) since the last principles update, which reaches the project's threshold (${status.threshold}). A principles update is due: bungo setup assist principles`;
	return status.threshold !== null ? `Voice log: ${status.reactions} reaction(s) since the last principles update; one is due at ${status.threshold}.` : `Voice log: ${status.reactions} reaction(s) since the last principles update. The project sets no threshold ("compounding": {"reactions_before_update": <n>} in a rules layer), so bungo only reports the count.`;
}
function loadPrinciplesUpdates(project) {
	return readJsonIfExists(setupFiles(project).principlesUpdates)?.updates ?? [];
}
/**
* `bungo round`: print the latest round of a story again, from the record:
* the reader card, what was fetched, the material check, the variants and
* the reviewer's notes. It starts nothing and writes nothing; it is how an
* agent that comes back to a project reads a round to its person.
*/
function cmdRound(deps, projectDir, storyId) {
	const project = openProject(projectDir ?? deps.cwd);
	const story = loadStory(project, storyId);
	const cap = reviewLoopCap(loadLayers(project, story))?.max_rounds ?? null;
	const loop = draftState(story, cap);
	const latest = loop.latest;
	if (!latest) throw notReady("no_draft", `Nothing has been drafted for story "${storyId}" yet. Write a round first: bungo draft --story ${storyId}`);
	const content = readRound(project, latest, story);
	const standard = loadStandard(project);
	const readerValue = readerValueOf(content.review);
	return {
		exit: 0,
		data: {
			story: storyId,
			round: latest.round,
			max_rounds: cap,
			revision: story.revision,
			draft: latest,
			variants: content.variants,
			review: content.review,
			fact_check: content.factCheck,
			feedback: content.feedback ? {
				id: content.feedback.id,
				status: content.feedback.status
			} : null,
			rhetoric_check: content.rhetoric,
			rejected_lines: content.rhetoric.filter((line) => line.status === "rejected"),
			reader: content.brief?.reader ?? null,
			material_check: content.brief?.claims ?? [],
			gaps: (content.brief?.claims ?? []).filter((claim) => claim.status === "gap"),
			left_out: leftOutView(latest),
			techniques: latest.techniques ?? null,
			reframe: latest.reframe ?? null,
			fill: content.fill,
			reader_value: readerValue,
			rejected_terms: readerValue.flatMap((item) => item.rejected.map((term) => ({
				variant: item.variant,
				...term
			}))),
			next: {
				state: loop.next,
				command: draftNextCommand(storyId, loop)
			}
		},
		text: [
			`Round ${latest.round}${cap !== null ? ` of ${cap}` : ""}, story ${storyId}. Recorded ${stamp(latest.recorded_at, deps.timeZone)}.`,
			"",
			...roundLines(content, standard?.title ?? null),
			...roundTechniqueLines(story, latest),
			"",
			...replayNotes(story, latest, storyId).map((line) => `Note: ${line}`),
			...draftLoopLines(storyId, loop, cap, story)
		]
	};
}
/**
* `bungo draft`: write one round, end to end, in the foreground. It puts
* the genre's principles and the goal together from the project's settings
* and shows them without asking; a writer writes two or three variants in
* one packet; one independent review pass reads them; and the variants are
* printed with the reviewer's notes. Nothing here is a gate in front of the
* person: they read the drafts and answer with `bungo feel` or `bungo accept`.
*/
async function cmdDraft(deps, projectDir, storyId, options) {
	if (!options.dryRun) requireHost(deps.env, "Writing a draft round");
	const project = openProject(projectDir ?? deps.cwd);
	const asm = assembleDraft(project, storyId, !options.dryRun);
	const assembled = assemblyLines(deps, asm);
	const assembly = {
		story: storyId,
		round: asm.round,
		max_rounds: asm.cap.max_rounds,
		genre: packetGenre(asm.genre),
		topic: asm.topic,
		material: asm.material.map(({ file: _file, ...rest }) => rest),
		goal: asm.goal,
		modules: asm.modules.switches,
		fill: asm.fill,
		standard: asm.standard ? {
			title: asm.standard.title,
			sha256: standardDigest(asm.standard),
			bars: asm.standard.bars.map((b) => b.id)
		} : null,
		steps: asm.steps.map((s) => ({
			step: s.def.id,
			role: s.def.role,
			route: s.route,
			network: s.def.network,
			...FILL_STEPS.includes(s.def.id) ? { only_when: "the brief finds a gap" } : {},
			skills: s.skills.filter((k) => k.why === "selected").map((k) => ({
				id: k.id,
				axis: k.axis
			}))
		})),
		warnings: asm.warnings,
		hints: asm.hints
	};
	const notes = [...asm.warnings.map((w) => `Warning: ${w}`), ...asm.hints.map((h) => `Hint: ${h}`)];
	const loop = asm.loop;
	const stop = (code, message) => notReady(code, message, { draft: {
		rounds: loop.rounds.length,
		next: loop.next
	} });
	if (loop.next === "feel") throw stop("waiting_for_reaction", `Round ${loop.rounds.length} of story "${storyId}" is written and waits for you. Say how it reads: bungo feel --story ${storyId} (or take one: bungo accept --story ${storyId}). The next round is written from your words.`);
	if (loop.next === "accepted") throw stop("already_accepted", `You accepted variant ${loop.acceptance?.variant ?? ""} of round ${loop.rounds.length}. To reopen the piece, say what should change: bungo feel --story ${storyId}`);
	if (loop.next === "cap") throw stop("round_cap_reached", `${loop.rounds.length} round(s) are written, which is the project's cap (review_loop.max_rounds = ${asm.cap.max_rounds}, ${asm.cap.from}). Accept the current draft: bungo accept --story ${storyId}, or raise the cap in a rules layer. Your last reaction is on record and goes into the next round.`);
	if (options.dryRun) {
		const held = /* @__PURE__ */ new Map();
		const first = asm.steps[0];
		const plan = planStep(asm, first, held);
		const earlier = listDraftRuns(project, storyId).filter((r) => r.round === asm.round && r.step === first.def.id);
		const built = buildStep(deps, asm, first, plan, earlier.length + 1, rejectedEarlier(earlier, plan.sha256));
		const fetcher = asm.steps.find((s) => s.def.id === "fill");
		const fillArgv = fetcher ? adapterFor(fetcher.route.kind).buildArgv({
			model: fetcher.route.model,
			effort: fetcher.route.effort,
			permissionMode: resolvePermissionMode(fetcher.route.permission_mode),
			permissions: {
				sandbox: "agent-default",
				network: fetcher.def.network
			},
			firstMessage: "<first message>",
			cwd: "<run-dir>"
		}) : null;
		return {
			exit: 0,
			data: {
				dry_run: true,
				assembly,
				packet: built.packet,
				package_sha256: built.package_sha256,
				prompt: built.prompt,
				argv: built.argv,
				fill: fetcher && asm.fill && fillArgv ? {
					max_attempts: asm.fill.max_attempts,
					max_gaps: asm.fill.max_gaps,
					from: asm.fill.from,
					role: fetcher.def.role,
					route: fetcher.route,
					network: fetcher.def.network,
					argv: fillArgv
				} : null
			},
			text: [
				"Dry run: nothing was written and hc was not contacted.",
				...assembled,
				`Would start with the ${first.def.id} step. argv: ${JSON.stringify(built.argv)}`,
				`  Its packet and the prompt its agent would read are in --json (packet, prompt).`,
				...fetcher && fillArgv ? [`Then, when the brief finds a gap, the fill step: ${routeText(fetcher.route)} as ${fetcher.def.role}, with network access, started without permission prompts. argv: ${JSON.stringify(fillArgv)}`, "  What it fetches is checked by bungo, attached as material, and checked again by the reviewer's role before the writer starts."] : [],
				...notes
			]
		};
	}
	const began = deps.now();
	for (const line of assembled) deps.progress(line);
	for (const line of notes) deps.progress(line);
	let hc;
	try {
		hc = await deps.connectHc(hcConfig(project));
	} catch (error) {
		throw notReady("hc_unreachable", `Could not reach hc (${error instanceof Error ? error.message : String(error)}). Nothing was started.`);
	}
	const held = /* @__PURE__ */ new Map();
	try {
		for (const step of asm.steps) {
			if (step.def.id === "fill") {
				await fillStep(deps, hc, asm, step, held);
				continue;
			}
			if (step.def.id === "recheck") {
				await recheckStep(deps, hc, asm, step, held);
				continue;
			}
			held.set(step.def.id, await runStep(deps, hc, asm, step, held));
			const made = step.def.id === "brief" ? firstBrief(asm, held) : null;
			if (made) for (const line of briefLines(made, asm.fill ? {
				fill: "next",
				caps: asm.fill
			} : { fill: "off" })) deps.progress(line);
		}
	} catch (error) {
		const written = held.get("write");
		if (error instanceof BungoError && written && !held.has("review")) {
			const variants = variantsOf(readCandidateJson(written.frozen, draftStep("write").required[0] ?? ""));
			for (const variant of variants) {
				deps.progress(`── Variant ${variant.id}: ${variant.approach} (not yet reviewed) ──`);
				deps.progress(variant.text.trimEnd());
				deps.progress("");
			}
			deps.progress("These variants are written but not yet reviewed, so the round is not on record. Run the same command again to finish it.");
		}
		if (error instanceof HcTransportError || error instanceof HcRpcError) throw notReady("hc_lost", `The connection to hc was lost while the round was being written (${error.message}). Nothing was recorded and nothing is lost: run \`bungo draft --story ${storyId}\` again and it picks up where it stopped.`);
		throw error;
	} finally {
		await hc.close().catch(() => void 0);
	}
	const current = loadStory(project, storyId);
	const now = draftState(current, asm.cap.max_rounds);
	if (now.rounds.length !== loop.rounds.length || now.reaction?.id !== loop.reaction?.id) throw conflict("story_moved", `Story "${storyId}" changed while the round was being written. Nothing was recorded; the collected steps are kept. Run \`bungo draft --story ${storyId}\` again.`);
	const writerRun = held.get("write").run;
	for (const done of held.values()) for (const target of done.run.review_targets) if (target.run_id !== writerRun.run_id || target.tree_sha256 !== writerRun.tree_sha256) throw conflict("review_of_other_bytes", `The ${done.run.step} step read another draft than the one this round holds. Nothing was recorded. Run \`bungo draft --story ${storyId}\` again.`);
	const at = deps.now().toISOString();
	const runs = asm.steps.filter((step) => held.has(step.def.id)).map((step) => {
		const done = held.get(step.def.id);
		return {
			step: step.def.id,
			role: step.def.role,
			run_id: done.run.run_id,
			attempt_id: attemptId(done.run),
			tree_sha256: done.run.tree_sha256,
			evidence: fileEvidence(project, done.run, done.frozen)
		};
	});
	const variants = variantsOf(readCandidateJson(held.get("write").frozen, draftStep("write").required[0] ?? ""));
	const rhetoric = (asm.feedback ? anchoredEntries(feedbackBrief(asm.feedback).entries).length > 0 : false) ? checkAnchors(reviewRhetoricOf(readCandidateJson(held.get("review").frozen, draftStep("review").required[0] ?? "")), materialTexts(asm)) : null;
	const made = heldBrief(asm, held);
	const gapIds = (made?.claims ?? []).filter((c) => c.status === "gap").map((c) => c.id);
	const record = {
		type: "draft",
		id: `draft-r${asm.round}-${deps.randomHex(8)}`,
		stage: "copy",
		round: asm.round,
		runs,
		goal: {
			id: asm.goal.id,
			sha256: digestJson({
				id: asm.goal.id,
				answers: asm.goal.answers
			}),
			from: asm.goal.from
		},
		genre: asm.genre?.id ?? null,
		modules: asm.modules.switches,
		variants: variants.map((v) => v.id),
		...loop.reaction ? { answers: loop.reaction.id } : {},
		...asm.feedback ? { feedback: asm.feedback.id } : {},
		...rhetoric !== null ? { rhetoric_check: rhetoric } : {},
		...made ? {
			reader: made.reader,
			material_check: made.claims
		} : {},
		...asm.fetched ? { fill: asm.fetched } : {},
		...asm.techniques ? { techniques: {
			choice: asm.techniques.choice,
			skills: asm.techniques.picked.map((p) => p.skill)
		} } : {},
		...asm.reframe ? { reframe: {
			records: asm.reframe.records,
			terms: asm.reframe.packet.terms
		} } : {},
		...gapIds.length > 0 ? { left_out: {
			gaps: gapIds,
			because: asm.modules.switches.fill ? "not_filled" : "fill_off"
		} } : {},
		recorded_at: at
	};
	const story = appendRecords(project, storyId, current.revision, [record]);
	for (const done of held.values()) saveRun(project, {
		...done.run,
		draft_record: record.id
	}, "adopted", `filed as part of ${record.id} at revision ${story.revision}`, at);
	const content = readRound(project, record, story);
	const atCap = asm.round >= asm.cap.max_rounds;
	const rejected = content.rhetoric.filter((line) => line.status === "rejected");
	const readerValue = readerValueOf(content.review);
	const rejectedTerms = readerValue.flatMap((item) => item.rejected.map((term) => ({
		variant: item.variant,
		...term
	})));
	const gaps = (content.brief?.claims ?? []).filter((claim) => claim.status === "gap");
	const dropped = leftOutView(record);
	const filledGaps = (content.fill?.gaps ?? []).filter((gap) => gap.status === "filled");
	return {
		exit: 0,
		data: {
			story: storyId,
			round: asm.round,
			max_rounds: asm.cap.max_rounds,
			revision: story.revision,
			draft: record,
			variants: content.variants,
			review: content.review,
			fact_check: content.factCheck,
			feedback: content.feedback ? {
				id: content.feedback.id,
				status: content.feedback.status
			} : null,
			rhetoric_check: content.rhetoric,
			rejected_lines: rejected,
			reader: content.brief?.reader ?? null,
			material_check: content.brief?.claims ?? [],
			gaps,
			left_out: dropped,
			techniques: record.techniques ?? null,
			reframe: record.reframe ?? null,
			fill: content.fill,
			reader_value: readerValue,
			rejected_terms: rejectedTerms,
			assembly,
			next: {
				feel: `bungo feel --story ${storyId}`,
				accept: `bungo accept --story ${storyId} --variant <id>`
			}
		},
		text: [
			`Round ${asm.round} of ${asm.cap.max_rounds}, story ${storyId}. Written ${clock(began, deps.timeZone)} to ${clock(deps.now(), deps.timeZone)} (${elapsed(began, deps.now())}).`,
			"",
			...roundLines(content, asm.standard?.title ?? null),
			...roundTechniqueLines(story, record),
			"",
			...asm.hints.map((h) => `Hint: ${h}`),
			...rejected.length > 0 ? [`${rejected.length} rhetorical line(s) rest on no real quote in the material and are rejected; they are listed above under "Rhetoric check".`] : [],
			...filledGaps.length > 0 ? [`${filledGaps.length} gap(s) got passages from the original sources this round; they are listed above under "Fetched for the gaps", each with its address.`] : [],
			...dropped ? leftOutLines(storyId, dropped) : [],
			...rejectedTerms.length > 0 ? [`${rejectedTerms.length} term(s) are used without an explanation the reader can follow and are rejected; they are listed above under "Reader value".`] : [],
			compoundingLine(project, asm.layers),
			...atCap ? [`This was round ${asm.round}, the last the project's cap allows. You can still say how it reads; to go on after that, accept one or raise the cap.`] : [],
			`Next: say how it reads, in your own words: bungo feel --story ${storyId}`,
			`  or take one as it is: bungo accept --story ${storyId} --variant <id>`
		]
	};
}
const MAX_REPLAY_BYTES = 262144;
const SOURCE_QUOTE_QUESTION = "Must every rhetorical line rest on a real quote in the material? [y] yes  ·  [n] no";
const ADD_QUESTION = "Anything to add? Type a field number and your words (1 material · 2 why · 3 rhetoric · 4 your version · 5 not seen), like `2 because ...`. Press Enter to finish.";
/**
* The extractor the project set up, or why there is none. Like every role it
* runs only on a route a rules layer names: without one the person's words
* are recorded and nothing is taken from them.
*/
function feelExtractor(project, layers) {
	const lock = loadLock(project);
	const composition = composeFeel(layers, lockedInfo(lock));
	if (!composition.route) return { missing: composition.route_placeholder !== void 0 ? `The extractor's route is still a placeholder (${composition.route_placeholder} in ${RULES_DIR}/layers/), so the words were not taken apart into entries. Fill in kind, model and effort; bungo does not pick a model.` : `No route is configured for the extractor, so the words were not taken apart into entries. To have that done, add "${FEEL_SCOPE}.${FEEL_ROLE}" to "routing" in a rules layer; bungo does not pick a model.` };
	adapterFor(composition.route.kind);
	const { skills, sources } = lockedPersonaSkills(project, lock, composition.skills.map((skill) => skill.id));
	return {
		route: {
			kind: composition.route.kind,
			model: composition.route.model,
			effort: composition.route.effort
		},
		skills,
		composition: composition.sha256,
		lock,
		sources
	};
}
/**
* The skills composed for a role of the feel scope, as the lock holds them,
* with the skills they reference. Refused when there is no lock or a skill
* differs from it.
*/
function lockedPersonaSkills(project, lock, ids) {
	if (ids.length === 0) return {
		skills: [],
		sources: null
	};
	if (!lock) throw conflict("no_lock", `${RULES_DIR}/skills-lock.json does not exist. Run \`bungo lock\` and review it first.`);
	const sources = loadSources(project);
	const closure = skillClosure(lock, ids);
	const needed = [...closure.selected, ...closure.referenced];
	const drift = verifyLock(lock, observeSkills(project, sources, needed), needed);
	if (drift.length > 0) throw conflict("lock_drift", `Skills differ from the lock. Review and run \`bungo lock\` first.\n${drift.map((d) => `  ${d.id}: ${d.kind} — ${d.detail}`).join("\n")}`, drift);
	return {
		skills: needed.map((id) => ({
			...lockedSkill(lock, id),
			why: closure.selected.includes(id) ? "selected" : "referenced"
		})),
		sources
	};
}
/**
* The same, for a command that records words first. A person's words are
* never held up by how the extractor is set up: a route that names an agent
* bungo has no adapter for, or a persona skill that differs from the lock,
* is a reason nothing was taken from the words, said after they are recorded.
*/
function extractorOrWhy(project, layers) {
	try {
		return feelExtractor(project, layers);
	} catch (error) {
		if (!(error instanceof BungoError)) throw error;
		return { missing: `The extractor could not be set up, so the words were not taken apart into entries: ${error.message}` };
	}
}
/** The contract of an extractor run: it may quote only the words the ledger holds for its reaction. */
function feelCollectSpec(project, run) {
	return {
		required: ["feedback.json"],
		optional: ["notes.md"],
		contract: (candidateDir) => {
			const reaction = loadStory(project, run.story).records.find((r) => r.type === "reaction" && r.id === run.reaction);
			return reaction ? validateExtraction(readCandidateJson(candidateDir, "feedback.json"), {
				reactionId: reaction.id,
				words: reaction.words
			}) : ["the reaction this run read is no longer on the ledger"];
		},
		environment: () => []
	};
}
/**
* Have the extractor read one reaction, in the foreground, with the same
* launch, first-output check and wait as a draft step. A result already held
* for the same inputs is reused; a run still at work is picked up.
*/
async function runExtraction(deps, project, story, layers, reaction, extractor, again = `bungo feel --story ${story.id}`) {
	const talk = {
		tag: "extract",
		what: "reading of the words",
		again,
		kept: "the words are on record and are not asked for again",
		rejected: "extraction_rejected"
	};
	const draft = story.records.find((r) => r.type === "draft" && r.id === reaction.draft);
	const inputs = [];
	const texts = [];
	const copies = [];
	const replay = reaction.source.kind === "replay" ? reaction.source : null;
	const words = `${JSON.stringify({
		schema: "bungo-reaction-words/v1",
		reaction: reaction.id,
		round: reaction.round,
		words: reaction.words,
		...replay ? { replayed_from: replay.said_at } : {}
	}, null, 2)}\n`;
	texts.push({
		to: "packet/inputs/reaction.json",
		text: words
	});
	inputs.push({
		name: "reaction",
		path: "packet/inputs/reaction.json",
		sha256: sha256(words)
	});
	for (const ref of draft?.runs ?? []) {
		if (ref.step !== "write" && ref.step !== "review") continue;
		const dir = path.join(project.root, ...ref.evidence.split("/"), "candidate");
		for (const entry of scanDir(dir)) {
			if (entry.type !== "file" || entry.path === "result.json") continue;
			const to = `packet/inputs/previous/${ref.step}/${entry.path}`;
			copies.push({
				from: path.join(dir, ...entry.path.split("/")),
				to
			});
			inputs.push({
				name: `previous/${ref.step}/${entry.path}`,
				path: to,
				sha256: entry.sha256
			});
		}
	}
	const topic = storyBrief(layers).topic ?? story.topic ?? null;
	const genre = packetGenre(resolveGenre(layers));
	const digest = digestJson({
		reaction: reaction.id,
		inputs: inputs.map((i) => ({
			name: i.name,
			sha256: i.sha256
		})),
		composition: extractor.composition,
		route: extractor.route,
		topic,
		genre
	});
	const read = (held) => ({
		...extractionOf(readCandidateJson(held.frozen, "feedback.json"), reaction.words),
		run: held,
		filed: null
	});
	const earlier = listFeelRuns(project, story.id).filter((r) => r.reaction === reaction.id);
	const reusable = earlier.findLast((r) => r.state === "held" && r.tree_sha256 !== void 0 && r.inputs_sha256 === digest);
	if (reusable) {
		const frozen = frozenDir(project, reusable.run_id);
		if (candidateDigest(scanDir(frozen)) === reusable.tree_sha256) {
			say(deps, `extract: using the result already collected (run ${reusable.run_id})`);
			return read({
				run: reusable,
				frozen
			});
		}
	}
	let hc;
	try {
		hc = await deps.connectHc(hcConfig(project));
	} catch (error) {
		throw notReady("hc_unreachable", `Could not reach hc (${error instanceof Error ? error.message : String(error)}), so the words were not read for entries. Nothing was started.`);
	}
	try {
		let run = await reconcileInFlight(deps, project, hc, earlier.findLast((r) => IN_FLIGHT.includes(r.state)) ?? null);
		if (run && run.inputs_sha256 !== digest) {
			await endStaleRun(deps, project, hc, run, talk);
			run = null;
		}
		if (run) say(deps, `extract: picking up run ${run.run_id} (terminal ${run.terminal.address})`);
		else {
			const now = deps.now().toISOString();
			const attempt = earlier.length + 1;
			const runId = `${now.slice(0, 10).replaceAll("-", "")}-${FEEL_SCOPE}-extract-${deps.randomHex(8)}`;
			const nonce = deps.randomHex(32);
			const candidateDir = candidateRel(reaction.round, attempt);
			const { packet, package_sha256 } = buildFeelPacket({
				runId,
				round: reaction.round,
				attempt,
				nonce,
				story: story.id,
				expectedRevision: story.revision,
				route: extractor.route,
				skills: extractor.skills,
				topic,
				genre,
				feel: {
					reaction: reaction.id,
					round: reaction.round,
					input: "reaction",
					words: reaction.words,
					previous: "previous",
					...replay ? { replayed_from: replay.said_at } : {}
				},
				inputs,
				candidateDir
			});
			const identity = {
				run_id: runId,
				round: reaction.round,
				attempt
			};
			const adapter = adapterFor(extractor.route.kind);
			const warnings = [];
			const { runDir, discoverable, candidateBind } = prepareRunDir(deps, project, adapter, {
				runId,
				candidateDir,
				packet,
				prompt: renderPrompt(packet, EXTRACTION_SHAPE),
				texts,
				copies,
				skills: extractor.skills,
				lock: extractor.lock,
				sources: extractor.sources
			}, warnings);
			const prepared = {
				schema: "bungo-feel-run/v1",
				run_id: runId,
				story: story.id,
				stage: FEEL_SCOPE,
				role: FEEL_ROLE,
				reaction: reaction.id,
				round: reaction.round,
				attempt,
				nonce,
				package_sha256,
				inputs_sha256: digest,
				state: "prepared",
				created_at: now,
				updated_at: now,
				run_dir: runDir,
				candidate_dir: candidateDir,
				route: packet.route,
				argv: adapter.buildArgv({
					model: extractor.route.model,
					effort: extractor.route.effort,
					permissionMode: resolvePermissionMode(extractor.route.permission_mode),
					permissions: {
						sandbox: "agent-default",
						network: false
					},
					firstMessage: firstMessageFor(identity),
					cwd: runDirOf(project, runId)
				}),
				terminal: {
					name: terminalName(`${FEEL_SCOPE}-extract`, runId, reaction.round, attempt),
					labels: {
						...hcConfig(project).labels,
						bungo_run: runId,
						bungo_attempt: attemptId(identity),
						bungo_story: story.id,
						bungo_stage: FEEL_SCOPE,
						bungo_role: FEEL_ROLE
					}
				},
				skills: extractor.skills,
				inputs: packet.inputs,
				review_targets: [],
				discoverable,
				candidate_bind: candidateBind,
				warnings,
				history: [{
					at: now,
					state: "prepared",
					note: "intent saved before contacting hc"
				}]
			};
			writeJson(stateFile(project, runId), prepared);
			run = await launchChecked(deps, project, hc, prepared, talk);
		}
		return read(await awaitHeld(deps, project, hc, run, talk, feelCollectSpec(project, run)));
	} catch (error) {
		if (error instanceof HcTransportError || error instanceof HcRpcError) throw notReady("hc_lost", `The connection to hc was lost while the words were being read (${error.message}). Run \`${talk.again}\` again and it picks up where it stopped; ${talk.kept}.`);
		throw error;
	} finally {
		await hc.close().catch(() => void 0);
	}
}
/** One proposed entry, as the person is shown it. */
function entryLines(entry) {
	const own = entry.field === "own_version";
	const lines = [];
	if (entry.quote !== null && entry.quote !== entry.text) lines.push(`  your words: "${brief(entry.quote, 240)}"`);
	lines.push(`  ${own ? "your line: " : "reads as:  "} ${entry.text}`);
	if (entry.anchor) lines.push(`  tied to:    ${entry.anchor.description !== "" ? entry.anchor.description : "no condition"}`, `  every rhetorical line must rest on a real quote in the material: ${entry.anchor.requires_source_quote ? "yes" : "no"}`);
	return lines;
}
function entrySummary(entry) {
	const anchor = entry.anchor ? ` (tied to: ${entry.anchor.description !== "" ? entry.anchor.description : "no condition"}; needs a source quote: ${entry.anchor.requires_source_quote ? "yes" : "no"})` : "";
	return `${FIELD_TEXT[entry.field].label}: ${brief(entry.text, 160)}${anchor}`;
}
/** An entry in the person's own typing: an answer to a question, or one they add. */
async function typedEntry(human, field, words, origin) {
	return {
		id: "",
		field,
		text: words,
		quote: null,
		origin,
		...field === "rhetoric" ? { anchor: {
			description: "",
			requires_source_quote: await yesNo(human, SOURCE_QUOTE_QUESTION)
		} } : {}
	};
}
async function editEntry(human, entry) {
	const words = await human.ask("Say it the way you mean it. Press Enter to leave the wording as it is.");
	const text = words.trim() === "" ? entry.text : words;
	let anchor = entry.anchor;
	if (entry.field === "rhetoric") {
		const was = entry.anchor ?? {
			description: "",
			requires_source_quote: false
		};
		const tied = (await human.ask(`What is it tied to? Press Enter to keep "${was.description !== "" ? was.description : "no condition"}"; type none for no condition.`)).trim();
		const need = (await human.ask(`${SOURCE_QUOTE_QUESTION}  ·  Enter keeps ${was.requires_source_quote ? "yes" : "no"}`)).trim().toLowerCase();
		const yes = need === "y" || need === "yes";
		const no = need === "n" || need === "no";
		if (need !== "" && !yes && !no) human.say(`  Not y or n, so it stays ${was.requires_source_quote ? "yes" : "no"}.`);
		anchor = {
			description: tied === "" ? was.description : tied.toLowerCase() === "none" ? "" : tied,
			requires_source_quote: yes ? true : no ? false : was.requires_source_quote
		};
	}
	if (!(text !== entry.text || anchor?.description !== entry.anchor?.description || anchor?.requires_source_quote !== entry.anchor?.requires_source_quote)) return entry;
	return {
		...entry,
		text,
		...anchor ? { anchor } : {},
		origin: "edited",
		proposed: entry.proposed ?? {
			text: entry.text,
			...entry.anchor ? { anchor: entry.anchor } : {}
		}
	};
}
/**
* The person goes through what was proposed: keeps, rewords or deletes each
* entry, answers or skips one short question per field that came back empty,
* and adds what is missing. Only what comes out of here is theirs.
*/
async function goThroughEntries(deps, proposal) {
	const human = deps.human;
	const kept = [];
	for (const [i, entry] of proposal.entries.entries()) {
		const choice = await keepEditDelete(human, [
			"",
			`${i + 1} of ${proposal.entries.length} · ${FIELD_TEXT[entry.field].label}`,
			...entryLines(entry)
		]);
		if (choice === "keep") kept.push(entry);
		else if (choice === "edit") kept.push(await editEntry(human, entry));
	}
	const questions = [];
	for (const item of proposal.questions) {
		human.say("");
		const answer = await human.ask(`${FIELD_TEXT[item.field].label}: ${item.question}  (press Enter to skip)`);
		const answered = answer.trim() !== "";
		questions.push({
			field: item.field,
			question: item.question,
			answered
		});
		if (answered) kept.push(await typedEntry(human, item.field, answer, "answered"));
	}
	human.say("");
	const most = FEEDBACK_FIELDS.length * 4;
	for (let asked = 0; asked < most; asked++) {
		if (asked === most - 1) human.say("  This is the last one that can be added in this sitting.");
		const answer = await human.ask(ADD_QUESTION);
		if (answer.trim() === "") break;
		const added = parseAddition(answer);
		if (!added) {
			human.say("  Start with a field number from 1 to 5, then your words.");
			continue;
		}
		kept.push(await typedEntry(human, added.field, added.words, "added"));
	}
	return {
		entries: kept.map((entry, i) => ({
			...entry,
			id: `f${i + 1}`
		})),
		questions
	};
}
/**
* Write a feedback record: the evidence of the extractor run, the record on
* the ledger, and, for entries a person confirmed, the rationale and rhetoric
* entries in the project's voice log. Unconfirmed entries are never filed there.
*/
function fileFeedback(deps, project, storyId, reaction, proposal, recordOf) {
	const at = deps.now().toISOString();
	const held = proposal.run;
	const extraction = held ? {
		run_id: held.run.run_id,
		attempt_id: attemptId(held.run),
		tree_sha256: held.run.tree_sha256,
		evidence: fileEvidence(project, held.run, held.frozen)
	} : proposal.filed;
	const record = {
		type: "feedback",
		id: `feedback-r${reaction.round}-${deps.randomHex(8)}`,
		stage: "copy",
		reaction: reaction.id,
		draft: reaction.draft,
		round: reaction.round,
		status: recordOf.status,
		entries: recordOf.entries,
		questions: recordOf.questions,
		extraction,
		...recordOf.confirms !== void 0 ? { confirms: recordOf.confirms } : {},
		...recordOf.picked !== void 0 && recordOf.picked.length > 0 ? { picked: recordOf.picked } : {},
		...recordOf.words !== void 0 ? { words: recordOf.words } : {},
		source: recordOf.source,
		recorded_at: at
	};
	const story = appendRecords(project, storyId, loadStory(project, storyId).revision, [record]);
	if (held) saveRun(project, {
		...held.run,
		feedback_record: record.id
	}, record.status === "dropped" ? "dropped" : "adopted", record.status === "dropped" ? `set aside by the person, ${record.id} at revision ${story.revision}` : `filed as part of ${record.id} at revision ${story.revision}`, at);
	const logged = [];
	if (record.status === "confirmed" && fromPerson(record.source)) {
		const person = record.source;
		const replayed = reaction.source.kind === "replay";
		const origin = {
			run_id: extraction?.run_id ?? "",
			story: storyId,
			round: reaction.round,
			reaction: reaction.id,
			...replayed ? { replayed: true } : {}
		};
		const confirmation = recordOf.confirmation ?? "";
		if (replayed) logged.push({
			id: `vl-${deps.randomHex(8)}`,
			kind: "reaction",
			direction: directionLabel(reaction.direction),
			words: reaction.words,
			origin: {
				...origin,
				ref: `story/${storyId}/${reaction.id}`
			},
			confirmation,
			source: person,
			recorded_at: at
		});
		for (const entry of record.entries) {
			if (!isAccumulating(entry.field)) continue;
			logged.push({
				id: `vl-${deps.randomHex(8)}`,
				kind: entry.field,
				direction: entry.text,
				words: entry.quote ?? entry.text,
				origin: {
					...origin,
					ref: `story/${storyId}/${record.id}/${entry.id}`
				},
				...entry.anchor ? { anchor: entry.anchor } : {},
				...entry.origin === "extracted" ? { agent_note: "the wording of this entry is the extractor's; the person kept it" } : {},
				confirmation,
				source: person,
				recorded_at: at
			});
		}
		if (logged.length > 0) {
			const log = {
				schema: "bungo-voice-log/v1",
				entries: [...loadSetup(project).voiceLog, ...logged]
			};
			writeJson(setupFiles(project).voiceLog, log);
		}
	}
	return {
		record,
		story,
		logged
	};
}
/**
* Whether single points of the same kind are on record from two or more
* reactions. The host only counts. Whether two of them say the same thing is
* for an agent to propose, another to review and the person to confirm.
*/
function recurrenceLines(project) {
	const kinds = kindsToCompare(pointsSinceUpdate(loadSetup(project).voiceLog, loadPrinciplesUpdates(project)).map((e) => ({
		kind: e.kind,
		reaction: e.origin.reaction ?? e.id
	})));
	return kinds.length > 0 ? [`${kinds.map((k) => `${k.entries} ${k.kind} entries from ${k.reactions} reactions`).join(" and ")} are on record since the last principles update. If one of them came back, it belongs in the principles: bungo setup assist principles has an agent compare them and propose it, another review it, and you confirm it.`] : [];
}
/**
* Take one reaction apart with the person: have the extractor read it (or
* take what an earlier, unconfirmed record proposed), let the person go
* through the entries, and write what they confirmed.
*/
async function confirmReaction(deps, project, story, layers, reaction, extractor) {
	const storyId = story.id;
	const replay = reaction.source.kind === "replay" ? reaction.source : null;
	const earlier = feedbackOf(story, reaction.id);
	if (replay) {
		heading(deps.human, `Replayed feedback to confirm. Story ${storyId}, round ${reaction.round}`, [
			`These words were read from a file and recorded as said at: "${replay.said_at}". Nobody has confirmed them at a terminal.`,
			"",
			...reaction.words.split("\n").map((line) => `> ${line}`),
			""
		]);
		if (!await yesNo(deps.human, "Are these your words, as you said them?")) {
			await confirm(deps.human, [`these replayed words are NOT yours; they are set aside and round ${reaction.round} waits for what you say`], "feedback_declined");
			const set = fileFeedback(deps, project, storyId, reaction, {
				run: null,
				filed: earlier?.extraction ?? null
			}, {
				status: "disowned",
				entries: [],
				questions: [],
				source: HUMAN_SOURCE,
				...earlier ? { confirms: earlier.id } : {}
			});
			return {
				record: set.record,
				story: set.story,
				lines: recorded([`the replayed words about round ${reaction.round} are not yours; they are set aside`], [])
			};
		}
	}
	let proposal;
	let unread = null;
	if (earlier) proposal = {
		entries: earlier.entries,
		questions: earlier.questions.filter((q) => !q.answered),
		run: null,
		filed: earlier.extraction
	};
	else if ("missing" in extractor) {
		if (!replay) return null;
		proposal = {
			entries: [],
			questions: [],
			run: null,
			filed: null
		};
	} else {
		deps.progress("Reading your words for what they come down to. An agent proposes; you decide. This takes a few minutes.");
		try {
			proposal = await runExtraction(deps, project, story, layers, reaction, extractor);
		} catch (error) {
			if (!replay || !(error instanceof BungoError)) throw error;
			unread = error.message;
			proposal = {
				entries: [],
				questions: [],
				run: null,
				filed: null
			};
		}
	}
	heading(deps.human, `What your words come down to. Story ${storyId}, round ${reaction.round}`, [...unread !== null ? [`No agent could read the words for entries: ${unread}`, "You can still confirm the words and add entries yourself, or cancel at the end and run this again later."] : [], proposal.entries.length > 0 ? `An agent read your words and proposes ${proposal.entries.length} entr${proposal.entries.length === 1 ? "y" : "ies"}. Nothing counts until you keep it.` : "No entry is proposed. You can add your own."]);
	const went = await goThroughEntries(deps, proposal);
	const confirmation = await confirm(deps.human, [...replay ? [`the words replayed from "${replay.said_at}" are yours: "${brief(reaction.words, 160)}"`] : [], ...went.entries.length > 0 ? went.entries.map(entrySummary) : ["no entry; your words stand as they are"]], "feedback_declined");
	const filed = fileFeedback(deps, project, storyId, reaction, proposal, {
		status: "confirmed",
		entries: went.entries,
		questions: went.questions,
		source: HUMAN_SOURCE,
		...earlier ? { confirms: earlier.id } : {},
		confirmation
	});
	const points = filed.logged.filter((e) => isAccumulating(e.kind));
	return {
		record: filed.record,
		story: filed.story,
		lines: recorded([`${went.entries.length} entr${went.entries.length === 1 ? "y" : "ies"} you confirmed${went.entries.length > 0 ? ` (${entryCounts(went.entries)})` : ""}, for round ${reaction.round} of story ${storyId}`, ...points.length > 0 ? [`${points.length} of them (${[...new Set(points.map((e) => e.kind))].join(", ")}) in the project's voice log`] : []], [])
	};
}
function nextAfterFeel(storyId, after, withEntries) {
	if (after.next === "accepted") return `you accepted variant ${after.acceptance?.variant ?? ""} of round ${after.rounds.length}; nothing more is written. To reopen the piece, say what should change: bungo feel --story ${storyId}`;
	return after.next === "cap" ? `the project's round cap is reached. Accept the current draft: bungo accept --story ${storyId}, or raise "review_loop": {"max_rounds": <n>} and then run bungo draft --story ${storyId}` : after.next === "feel" ? `bungo feel --story ${storyId}   (round ${after.rounds.length} waits for what you say)` : withEntries ? `bungo draft --story ${storyId}   (the writer answers each entry; the reviewer checks each)` : `bungo draft --story ${storyId}   (the next round is written from your words)`;
}
/** What was assembled for a rewrite, for the person to read. Not a question. */
function rewriteAssemblyLines(deps, asm) {
	const rewrite = asm.rewrite;
	const writer = asm.steps.find((s) => s.def.id === "rewrite");
	const reviewer = asm.steps.find((s) => s.def.id === "align");
	const selected = (step, axis) => step.skills.filter((s) => s.why === "selected" && s.axis === axis).map((s) => s.id);
	const list = (ids) => ids.length > 0 ? ids.join(", ") : "none";
	const persona = [...new Set(asm.steps.flatMap((step) => step.skills.filter((s) => s.why === "selected" && s.axis === "persona").map((s) => s.id)))];
	const genre = asm.genre;
	return [
		`Rewrite ${asm.round} for story ${asm.story.id}. Assembled from the project's settings; nothing here needs your approval:`,
		`  style:       ${rewrite.style}`,
		`  align to:    ${rewrite.align_to ?? "no person named — judged by genre, goal, facts and visuals"}`,
		`  base:        ${rewrite.previous ? `rewrite ${rewrite.previous.id} (${rewrite.previous.script.scenes.length} scenes), from ${rewrite.base.draft} variant ${rewrite.base.variant}` : `${rewrite.base.draft} variant ${rewrite.base.variant}`}`,
		...rewrite.reaction ? [`  you said:    "${brief(rewrite.reaction.words, 160)}"`, `  direction:   ${rewrite.reaction.direction.from === "none" ? "none chosen; your words are the direction" : directionLabel(rewrite.reaction.direction)}`] : [],
		`  genre:       ${genre ? `${genre.id}${genre.kind !== void 0 ? ` (kind: ${genre.kind})` : ""}, declared in ${genre.from.layer}:${genre.from.layer_id}, chosen by ${genre.chosen_by.layer}:${genre.chosen_by.layer_id}` : "none named"}`,
		`  topic:       ${asm.topic ?? "none; the material says what it is about"}`,
		`  material:    ${asm.material.length > 0 ? asm.material.map((m) => `${m.name} (${m.kind}, ${sizeText(m.bytes)})`).join(", ") : "none"}`,
		`  goal:        ${asm.goal.from === "story" ? "this piece's own" : "the project's default"}, recorded ${stamp(asm.goal.recorded_at, deps.timeZone)}`,
		`                 for: ${asm.goal.answers.audience}`,
		`                 to do: ${asm.goal.answers.desired_action}`,
		`                 takes away: ${asm.goal.answers.takeaway}`,
		`  principles:  ${list(selected(writer, "principles"))}`,
		`  style:       ${list(selected(writer, "style"))}`,
		`  route:       ${list(selected(writer, "route"))}`,
		...persona.length > 0 ? [`  persona:     ${persona.join(", ")}`] : [],
		`  reviewer:    ${routeText(reviewer.route)} as ${reviewer.def.role}`,
		`  modules:     ${moduleLine(asm.modules)}`,
		`  standard:    ${asm.standard ? `"${asm.standard.title}" (${asm.standard.bars.map((b) => b.id).join(", ")}); the reviewer notes each bar` : "none; the reviewer judges from the principles and the goal"}`
	];
}
/**
* `bungo rewrite --story <id> --style <word> [--align-to <person>] [--from <variant>] [--dry-run]`:
* from the base copy already accepted (or the variant named with --from, or
* the latest round's v1), a writer step on the script stage rewrites it into
* a full script in the named style, and a separate reviewer run performs the
* alignment step — voice first, then goal, facts, and visuals second. The
* ledger holds one rewrite record per invocation; the script is final only
* when a person says so.
*/
async function cmdRewrite(deps, projectDir, storyId, style, options = {}) {
	if (!options.dryRun) requireHost(deps.env, "Rewriting a draft");
	const project = openProject(projectDir ?? deps.cwd);
	const asm = assembleRewrite(deps, project, storyId, style, options.alignTo ?? null, options.from, options.fromRewrite);
	const rewrite = asm.rewrite;
	const assembled = rewriteAssemblyLines(deps, asm);
	const assembly = {
		story: storyId,
		rewrite: asm.round,
		style: rewrite.style,
		align_to: rewrite.align_to,
		base: {
			draft: rewrite.base.draft,
			variant: rewrite.base.variant,
			...rewrite.base.rewrite ? { rewrite: rewrite.base.rewrite } : {}
		},
		...rewrite.reaction ? { reaction: rewrite.reaction.id } : {},
		genre: packetGenre(asm.genre),
		topic: asm.topic,
		material: asm.material.map(({ file: _file, ...rest }) => rest),
		goal: asm.goal,
		modules: asm.modules.switches,
		standard: asm.standard ? {
			title: asm.standard.title,
			sha256: standardDigest(asm.standard),
			bars: asm.standard.bars.map((b) => b.id)
		} : null,
		steps: asm.steps.map((s) => ({
			step: s.def.id,
			role: s.def.role,
			route: s.route,
			network: s.def.network,
			skills: s.skills.filter((k) => k.why === "selected").map((k) => ({
				id: k.id,
				axis: k.axis
			}))
		})),
		warnings: asm.warnings,
		hints: asm.hints
	};
	const notes = [...asm.warnings.map((w) => `Warning: ${w}`), ...asm.hints.map((h) => `Hint: ${h}`)];
	if (options.dryRun) {
		const held = /* @__PURE__ */ new Map();
		const first = asm.steps[0];
		const plan = planStep(asm, first, held);
		const earlier = listDraftRuns(project, storyId).filter((r) => r.round === asm.round && r.step === first.def.id && r.rewrite_id === rewrite.id);
		const built = buildStep(deps, asm, first, plan, earlier.length + 1, rejectedEarlier(earlier, plan.sha256));
		return {
			exit: 0,
			data: {
				dry_run: true,
				assembly,
				packet: built.packet,
				package_sha256: built.package_sha256,
				prompt: built.prompt,
				argv: built.argv
			},
			text: [
				"Dry run: nothing was written and hc was not contacted.",
				...assembled,
				`Would start with the ${first.def.id} step. argv: ${JSON.stringify(built.argv)}`,
				`  Its packet and the prompt its agent would read are in --json (packet, prompt).`,
				...notes
			]
		};
	}
	const began = deps.now();
	for (const line of assembled) deps.progress(line);
	for (const line of notes) deps.progress(line);
	let hc;
	try {
		hc = await deps.connectHc(hcConfig(project));
	} catch (error) {
		throw notReady("hc_unreachable", `Could not reach hc (${error instanceof Error ? error.message : String(error)}). Nothing was started.`);
	}
	const held = /* @__PURE__ */ new Map();
	try {
		for (const step of asm.steps) {
			held.set(step.def.id, await runStep(deps, hc, asm, step, held));
			const made = step.def.id === "brief" ? firstBrief(asm, held) : null;
			if (made) for (const line of briefLines(made, asm.fill ? {
				fill: "next",
				caps: asm.fill
			} : { fill: "off" })) deps.progress(line);
		}
	} catch (error) {
		const written = held.get("rewrite");
		if (error instanceof BungoError && written && !held.has("align")) {
			const scenes = scenesOf(readCandidateJson(written.frozen, rewriteStep("rewrite")?.required[0] ?? ""));
			for (const scene of scenes) {
				deps.progress(`── Scene ${scene.id} (${scene.timing_seconds}s, not yet aligned) ──`);
				deps.progress(`Picture: ${scene.picture}`);
				deps.progress(`Voiceover: ${scene.voiceover}`);
				if (scene.on_screen !== null) deps.progress(`On screen: ${scene.on_screen}`);
				deps.progress("");
			}
			deps.progress("This script is written but not yet aligned, so the rewrite is not on record. Run the same command again to finish it.");
		}
		if (error instanceof HcTransportError || error instanceof HcRpcError) throw notReady("hc_lost", `The connection to hc was lost while the rewrite was being written (${error.message}). Nothing was recorded and nothing is lost: run \`bungo rewrite --story ${storyId} --style ${style}\` again and it picks up where it stopped.`);
		throw error;
	} finally {
		await hc.close().catch(() => void 0);
	}
	const current = loadStory(project, storyId);
	if (current.revision !== asm.story.revision) throw conflict("story_moved", `Story "${storyId}" changed while the rewrite was being written. Nothing was recorded; the collected steps are kept. Run \`bungo rewrite --story ${storyId} --style ${style}\` again.`);
	const writerRun = held.get("rewrite").run;
	for (const done of held.values()) for (const target of done.run.review_targets) if (target.run_id !== writerRun.run_id || target.tree_sha256 !== writerRun.tree_sha256) throw conflict("review_of_other_bytes", `The ${done.run.step} step read another script than the one this rewrite holds. Nothing was recorded. Run \`bungo rewrite --story ${storyId} --style ${style}\` again.`);
	const at = deps.now().toISOString();
	const runs = asm.steps.filter((step) => held.has(step.def.id)).map((step) => {
		const done = held.get(step.def.id);
		return {
			step: step.def.id,
			role: step.def.role,
			run_id: done.run.run_id,
			attempt_id: attemptId(done.run),
			tree_sha256: done.run.tree_sha256,
			evidence: fileEvidence(project, done.run, done.frozen)
		};
	});
	const scriptDoc = readCandidateJson(held.get("rewrite").frozen, SCRIPT_FILE);
	const alignmentDoc = readCandidateJson(held.get("align").frozen, ALIGNMENT_FILE);
	const scenes = scenesOf(scriptDoc);
	const text = scriptText({
		schema: "bungo-script/v1",
		goal_ref: asm.goal.id,
		scenes
	});
	const materialText = materialTexts(asm).map((m) => m.text).join("\n");
	const facts = checkScriptFacts({
		script: text,
		base: rewrite.base.text,
		material: materialText
	});
	const markers = markersOf(alignmentDoc);
	const markerCheck = checkVoiceMarkers({
		script: text,
		markers
	});
	const unconfirmed = rewrite.voice_skill ? [] : markers.map((m) => m.marker);
	const totalSeconds = scenes.reduce((sum, scene) => sum + (Number.parseFloat(scene.timing_seconds) || 0), 0);
	const record = {
		...newRewriteRecord({
			id: rewrite.id,
			style: rewrite.style,
			alignTo: rewrite.align_to,
			base: {
				draft: rewrite.base.draft,
				variant: rewrite.base.variant,
				...rewrite.base.rewrite ? { rewrite: rewrite.base.rewrite } : {}
			}
		}),
		script: {
			scenes: scenes.length,
			timing_seconds: String(totalSeconds)
		},
		alignment: {
			voice_fit: alignmentDoc.voice.fit,
			facts_kept: facts.kept,
			facts_missing: facts.missing,
			facts_invented: facts.invented,
			visual_mismatches: alignmentDoc.visuals.mismatches,
			voice_markers_unconfirmed: unconfirmed
		},
		runs: runs.map((r) => r.run_id),
		evidence: `story-roadmap/runs/${rewrite.id}`
	};
	const story = appendRecords(project, storyId, current.revision, [record]);
	for (const done of held.values()) saveRun(project, {
		...done.run,
		draft_record: record.id
	}, "adopted", `filed as part of ${record.id} at revision ${story.revision}`, at);
	const sceneLines = scenes.flatMap((scene) => [
		`── Scene ${scene.id} (${scene.timing_seconds}s) ──`,
		`Picture: ${scene.picture}`,
		`Voiceover: ${scene.voiceover}`,
		...scene.on_screen !== null ? [`On screen: ${scene.on_screen}`] : [],
		""
	]);
	return {
		exit: 0,
		data: {
			story: storyId,
			rewrite: record,
			script: {
				scenes,
				timing_seconds: totalSeconds
			},
			alignment: alignmentDoc,
			facts,
			voice_markers_found: markerCheck.found.map((m) => m.marker),
			voice_markers_missing: markerCheck.missing.map((m) => m.marker),
			voice_markers_unconfirmed: unconfirmed,
			assembly
		},
		text: [
			`Rewrite ${asm.round} for story ${storyId}, style ${style}${rewrite.align_to ? `, aligned to ${rewrite.align_to}` : ""}. Written ${clock(began, deps.timeZone)} to ${clock(deps.now(), deps.timeZone)} (${elapsed(began, deps.now())}).`,
			"",
			...sceneLines,
			`Voice: ${alignmentDoc.voice.fit} — ${alignmentDoc.voice.notes}`,
			`Goal: ${alignmentDoc.goal.fit} — ${alignmentDoc.goal.notes}`,
			`Facts kept: ${facts.kept.length > 0 ? facts.kept.join(", ") : "none"}`,
			...facts.missing.length > 0 ? [`Facts dropped by the script: ${facts.missing.join(", ")}`] : [],
			...facts.invented.length > 0 ? [`${facts.invented.length} number(s) in the script are in neither the base nor the material: ${facts.invented.join(", ")}`] : [],
			...markerCheck.missing.length > 0 ? [`${markerCheck.missing.length} voice marker(s) rest on a span the host cannot find in the script and are rejected: ${markerCheck.missing.map((m) => m.marker).join(", ")}`] : [],
			...unconfirmed.length > 0 ? [`${unconfirmed.length} voice marker(s) rest on no composed voice skill and stay unconfirmed: ${unconfirmed.join(", ")}`] : [],
			...alignmentDoc.visuals.mismatches.length > 0 ? [`Visual mismatches: ${alignmentDoc.visuals.mismatches.join("; ")}`] : [],
			...alignmentDoc.left_out.length > 0 ? [`Left out, by claim id: ${alignmentDoc.left_out.join(", ")}`] : [],
			"",
			...asm.hints.map((h) => `Hint: ${h}`),
			`Next: read the script above. To say how it reads: bungo feel --story ${storyId} --rewrite ${record.id}`,
			`  To rewrite it again from this script: bungo rewrite --story ${storyId} --style <word> --from-rewrite ${record.id}${rewrite.align_to ? ` --align-to ${rewrite.align_to}` : ""}`
		]
	};
}
/**
* `bungo feel --rewrite <id>`: the person says how a rewrite reads (D-36).
* The words are recorded exactly as typed or relayed, first, with the
* rewrite named on the record. There are no entries to decide for a rewrite
* reaction — no extractor, no reframer, no replay — so the entry-deciding
* flags and --replay are refused here; the words are the direction, carried
* verbatim into the next rewrite from this rewrite.
*/
async function feelRewrite(deps, project, storyId, rewriteId, options) {
	const story = loadStory(project, storyId);
	const record = story.records.find((r) => r.type === "rewrite" && r.id === rewriteId);
	if (!record) throw notReady("rewrite_missing", `Story "${storyId}" has no rewrite "${rewriteId}". Nothing was recorded.`);
	if (options.replay !== void 0 || options.replaySource !== void 0 || options.replayedWords !== void 0 || (options.keepText ?? []).length > 0 || (options.editText ?? []).length > 0 || (options.add ?? []).length > 0 || options.noEntries === true || options.needsSourceQuote === true || options.run !== void 0 || options.drop === true) throw configError("rewrite_feel_takes_words", `A reaction to a rewrite takes only the person's words: bungo feel --story ${storyId} --rewrite ${rewriteId} --relayed-from <where> --verbatim "<their words>" [--direction "<their words>"]. There are no entries to decide for a rewrite reaction. Nothing was recorded.`);
	const { script } = readRewriteScript(project, storyId, record);
	const round = story.records.find((r) => r.type === "draft" && r.id === record.base.draft)?.round ?? 0;
	const template = `bungo feel --story ${storyId} --rewrite ${rewriteId} ${RELAY_HINT}`;
	const relay = relayed(deps, options, "Recording how a rewrite reads", template);
	let words;
	let direction;
	let source;
	let confirmation;
	if (relay) {
		words = relay.words;
		direction = parseDirection(options.direction ?? "", []);
		source = relayedSource(relay.from, relay.words);
		confirmation = sourceText(source);
	} else {
		requirePerson(deps.human, deps.env, "Recording how a rewrite reads", template);
		heading(deps.human, `How does it read? Story ${storyId}, rewrite ${rewriteId}`, ["Your words are recorded exactly as typed, and the next rewrite is written from them.", ""]);
		for (const scene of script.scenes) {
			deps.human.say(`── Scene ${scene.id} (${scene.timing_seconds}s) ──`);
			deps.human.say(`Picture: ${scene.picture}`);
			deps.human.say(`Voiceover: ${scene.voiceover}`);
			if (scene.on_screen !== null) deps.human.say(`On screen: ${scene.on_screen}`);
			deps.human.say("");
		}
		const typed = await deps.human.ask("How does it read? Say it in your own words.");
		if (typed.trim() === "") throw notReady("reaction_empty", "No answer was typed. Nothing was recorded.");
		direction = parseDirection(await deps.human.ask("Where should the next rewrite go? Type a direction of your own, or press Enter for none."), []);
		const directionText = direction.from === "person" ? `"${brief(direction.words)}" (your own)` : "none; your words are the direction";
		confirmation = await confirm(deps.human, [`how it reads: "${brief(typed, 200)}"`, `direction for the next rewrite: ${directionText}`], "reaction_declined");
		words = typed;
		source = HUMAN_SOURCE;
	}
	const at = deps.now().toISOString();
	const reaction = {
		type: "reaction",
		id: `reaction-rw-${deps.randomHex(8)}`,
		stage: "copy",
		draft: record.base.draft,
		round,
		rewrite: record.id,
		words,
		direction,
		source,
		recorded_at: at
	};
	const next = appendRecords(project, storyId, story.revision, [reaction]);
	const writeRun = listDraftRuns(project, storyId).find((r) => r.step === "rewrite" && r.rewrite_id === record.id);
	const entry = {
		id: `vl-${deps.randomHex(8)}`,
		kind: "reaction",
		direction: directionLabel(direction),
		words,
		origin: {
			run_id: writeRun?.run_id ?? "",
			ref: `story/${storyId}/${reaction.id}`,
			story: storyId,
			round
		},
		confirmation,
		source,
		recorded_at: at
	};
	const log = {
		schema: "bungo-voice-log/v1",
		entries: [...loadSetup(project).voiceLog, entry]
	};
	writeJson(setupFiles(project).voiceLog, log);
	return {
		exit: 0,
		data: {
			story: storyId,
			rewrite: record.id,
			reaction,
			voice_log_entry: entry.id,
			revision: next.revision
		},
		text: [
			...recorded([
				`the person's reaction to rewrite ${record.id} of story ${storyId} (${reaction.id}, revision ${next.revision}), ${sourceText(source)}: "${brief(words, 200)}"`,
				`direction for the next rewrite: ${direction.from === "person" ? `"${brief(direction.words)}" (their own)` : "none; your words are the direction"}`,
				`the same words in the project's voice log (${SETUP_REL}/voice-log.json)`
			], []),
			compoundingLine(project, loadLayers(project, next)),
			...recurrenceLines(project),
			`Next: rewrite it again from this script: bungo rewrite --story ${storyId} --style <word> --from-rewrite ${record.id}`
		]
	};
}
/**
* `bungo feel`: the person says how the latest round reads, in their own
* words, and may pick one of the directions the reviewer offered or type
* one. The words are recorded exactly as typed, first. Then, when the
* project routes an extractor, an agent proposes what the words come down
* to in five fields, and the person keeps, rewords, deletes or adds entries
* before anything of that is recorded.
*
* With `--replay <file> --replay-source <where>` it records words the person
* already said somewhere else. That path is labelled as a replay everywhere,
* confirms nothing, and is described in `feelReplay`.
*/
async function cmdFeel(deps, projectDir, storyId, options = {}) {
	const project = openProject(projectDir ?? deps.cwd);
	if (options.rewrite !== void 0) return feelRewrite(deps, project, storyId, options.rewrite, options);
	if (options.run !== void 0 || options.drop === true) return feelHeldRun(deps, project, storyId, options);
	if (options.replay !== void 0 || options.replaySource !== void 0) return feelReplay(deps, project, storyId, options);
	const feelRelay = `bungo feel --story ${storyId} ${RELAY_HINT}`;
	const relay = relayed(deps, options, "Recording how a draft reads", feelRelay);
	if (relay) return feelRelayed(deps, project, storyId, options, relay);
	requirePerson(deps.human, deps.env, "Recording how a draft reads", feelRelay);
	let story = loadStory(project, storyId);
	const layers = loadLayers(project, story);
	const cap = reviewLoopCap(layers)?.max_rounds ?? null;
	const latest = draftState(story, cap).latest;
	if (!latest) throw notReady("no_draft", `Nothing has been drafted for story "${storyId}" yet. Write a round first: bungo draft --story ${storyId}`);
	const extractor = extractorOrWhy(project, layers);
	const text = [];
	const done = (exit, data, lines) => {
		const after = draftState(story, cap);
		return {
			exit,
			data: {
				story: storyId,
				revision: story.revision,
				draft: {
					rounds: after.rounds.length,
					next: after.next
				},
				...data
			},
			text: [
				...text,
				...lines,
				compoundingLine(project, layers),
				...recurrenceLines(project)
			]
		};
	};
	let confirmed = null;
	for (const replayed of unconfirmedReplays(story)) {
		const step = await confirmReaction(deps, project, story, layers, replayed, extractor);
		if (!step) continue;
		story = step.story;
		confirmed = step.record;
		text.push(...step.lines);
	}
	const loop = draftState(story, cap);
	if (confirmed && loop.reaction?.id === confirmed.reaction) return done(0, { feedback: confirmed }, [`Next: ${nextAfterFeel(storyId, loop, confirmed.entries.length > 0)}`]);
	const open = loop.reaction;
	if (!confirmed && open && fromPerson(open.source) && feedbackOf(story, open.id) === null && !("missing" in extractor)) {
		deps.human.say(`What you said about round ${open.round} is on record: "${brief(open.words, 160)}". Its entries were never gone through.`);
		if ((await deps.human.ask("Press Enter to go through what it comes down to, or type new to say something else about the round instead.")).trim().toLowerCase() !== "new") try {
			const step = await confirmReaction(deps, project, story, layers, open, extractor);
			if (step) {
				story = step.story;
				return done(0, {
					reaction: open,
					feedback: step.record
				}, [...step.lines, `Next: ${nextAfterFeel(storyId, draftState(story, cap), step.record.entries.length > 0)}`]);
			}
		} catch (error) {
			if (!(error instanceof BungoError)) throw error;
			return done(3, {
				reaction: open,
				feedback: null,
				entries_problem: error.code
			}, [
				`No entries were recorded: ${error.message}`,
				`Next: bungo feel --story ${storyId}   (your words are on record; type new there to say something else instead)`,
				`  or write the next round from the words alone: bungo draft --story ${storyId}`
			]);
		}
	}
	const content = readRound(project, latest, story);
	const standard = loadStandard(project);
	const held = heldUndecided(project, story);
	if (held.length > 0) {
		deps.human.say("Proposed entries nobody decided are still held:");
		for (const line of heldRunLines(story, held)) deps.human.say(line);
		deps.human.say(`To decide one instead, without a new reaction: bungo feel --story ${storyId} --run <run id> (add --drop to set it aside).${loop.acceptance ? " A new reaction reopens the accepted piece." : ""}`);
	}
	heading(deps.human, `How does it read? Story ${storyId}, round ${latest.round}${cap !== null ? ` of ${cap}` : ""}`, ["Your words are recorded exactly as typed, and the next round is written from them.", ""]);
	for (const line of roundLines(content, standard?.title ?? null)) deps.human.say(line);
	deps.human.say("");
	const stopped = (why) => done(3, {
		feedback: confirmed,
		reaction: null
	}, [`No reaction to round ${latest.round} was recorded: ${why}`, `Next: bungo feel --story ${storyId}   (round ${latest.round} still waits for what you say)`]);
	const words = await deps.human.ask("How does it read? Say it in your own words.");
	if (words.trim() === "") {
		if (text.length > 0) return stopped("no answer was typed.");
		throw notReady("reaction_empty", "No answer was typed. Nothing was recorded.");
	}
	const direction = parseDirection(await deps.human.ask("Where should the next round go? Type the number of a direction above, type a direction of your own, or press Enter for none."), content.review.directions);
	const directionText = direction.from === "reviewer" ? `${direction.label} (offered by the reviewer)` : direction.from === "person" ? `"${brief(direction.words)}" (your own)` : "none; your words are the direction";
	let typed;
	try {
		typed = await confirm(deps.human, [`how it reads: "${brief(words, 200)}"`, `direction for the next round: ${directionText}`], "reaction_declined");
	} catch (error) {
		if (text.length > 0 && error instanceof BungoError) return stopped("you cancelled it.");
		throw error;
	}
	const at = deps.now().toISOString();
	const record = {
		type: "reaction",
		id: `reaction-r${latest.round}-${deps.randomHex(8)}`,
		stage: "copy",
		draft: latest.id,
		round: latest.round,
		words,
		direction,
		source: HUMAN_SOURCE,
		recorded_at: at
	};
	story = appendRecords(project, storyId, story.revision, [record]);
	const setup = loadSetup(project);
	const entry = {
		id: `vl-${deps.randomHex(8)}`,
		kind: "reaction",
		direction: directionLabel(direction),
		words,
		origin: {
			run_id: latest.runs.find((r) => r.step === "write")?.run_id ?? "",
			ref: `story/${storyId}/${record.id}`,
			story: storyId,
			round: latest.round
		},
		confirmation: typed,
		source: HUMAN_SOURCE,
		recorded_at: at
	};
	const log = {
		schema: "bungo-voice-log/v1",
		entries: [...setup.voiceLog, entry]
	};
	writeJson(setupFiles(project).voiceLog, log);
	const wordsRecorded = recorded([`your reaction to round ${latest.round} of story ${storyId} (${record.id}, revision ${story.revision})`, `the same words in the project's voice log (${SETUP_REL}/voice-log.json)`], []);
	const data = {
		reaction: record,
		voice_log_entry: entry.id
	};
	const withTerms = async (exit, got, lines) => {
		const terms = await reframeAfterFeel(deps, project, story, layers, record, null);
		story = terms.story;
		return done(exit, {
			...got,
			...terms.data
		}, beforeNext(lines, terms.lines));
	};
	if ("missing" in extractor) return await withTerms(0, {
		...data,
		feedback: null
	}, [
		...wordsRecorded,
		`Hint: ${extractor.missing}`,
		`Next: ${nextAfterFeel(storyId, draftState(story, cap), false)}`
	]);
	for (const line of wordsRecorded) deps.human.say(line);
	try {
		const step = await confirmReaction(deps, project, story, layers, record, extractor);
		if (step) {
			story = step.story;
			return await withTerms(0, {
				...data,
				feedback: step.record
			}, [
				...wordsRecorded,
				...step.lines,
				`Next: ${nextAfterFeel(storyId, draftState(story, cap), step.record.entries.length > 0)}`
			]);
		}
	} catch (error) {
		if (!(error instanceof BungoError)) throw error;
		return await withTerms(3, {
			...data,
			feedback: null,
			entries_problem: error.code
		}, [
			...wordsRecorded,
			`No entries were recorded: ${error.message}`,
			`Next: bungo feel --story ${storyId}   (it goes on from your words; they are not asked for again)`,
			`  or write the next round from the words alone: bungo draft --story ${storyId}`
		]);
	}
	return await withTerms(0, {
		...data,
		feedback: null
	}, [...wordsRecorded, `Next: ${nextAfterFeel(storyId, draftState(story, cap), false)}`]);
}
/**
* The proposed entries as the agent reads them back to its person: each
* numbered, with its full text, which is what a relayed pick names it by.
*/
function readBackLines(proposal) {
	const lines = [];
	for (const [i, entry] of proposal.entries.entries()) {
		const own = entry.field === "own_version";
		lines.push(listItem(String(i + 1), entry.text, [
			`${own ? "your line, as " : ""}${FIELD_TEXT[entry.field].label}`,
			...entry.quote !== null && entry.quote !== entry.text ? [`your words: "${brief(entry.quote, 240)}"`] : [],
			...entry.anchor ? [`tied to: ${entry.anchor.description !== "" ? entry.anchor.description : "no condition"}`, `every rhetorical line must rest on a real quote in the material: ${entry.anchor.requires_source_quote ? "yes" : "no"}`] : []
		], "  "));
	}
	for (const item of proposal.questions) lines.push(`  ?  ${FIELD_TEXT[item.field].label} (\`${item.field}\`): ${item.question}`);
	return lines;
}
/** The proposed entries for --json: each with its number and the text a relayed pick names it by. */
function readBackItems(proposal) {
	return proposal.entries.map((entry, i) => ({
		number: String(i + 1),
		text: entry.text
	}));
}
/**
* What the person decided about the proposed entries, as it was relayed:
* which they keep and which they reworded, each named by its text as it was
* read back, and what they add. Nothing is kept by default: an entry that is
* not named is dropped.
*/
function relayedEntries(proposal, options, template) {
	const items = readBackItems(proposal);
	const chosen = relayedSelection({
		action: "Recording what the person's words come down to",
		template,
		noun: "entry",
		plural: "entries",
		texts: items.map((item) => item.text),
		numbers: items.map((item) => item.number),
		listing: readBackLines({
			entries: proposal.entries,
			questions: []
		}),
		items
	}, options, "<the entry's text>=<their words>");
	const kept = /* @__PURE__ */ new Map();
	for (const [at, words] of [...chosen.entries()].sort((x, y) => x[0] - y[0])) {
		const entry = proposal.entries[at];
		kept.set(at, words === null ? entry : {
			...entry,
			text: words,
			origin: "edited",
			proposed: entry.proposed ?? {
				text: entry.text,
				...entry.anchor ? { anchor: entry.anchor } : {}
			}
		});
	}
	const added = [];
	for (const item of options.add ?? []) {
		const eq = item.indexOf("=");
		const said = eq === -1 ? null : parseAddition(`${item.slice(0, eq)}: ${item.slice(eq + 1)}`);
		if (!said) throw configError("invalid_addition", `--add takes "<field>=<their words>", with the field one of ${FEEDBACK_FIELDS.join(", ")}. Nothing was recorded.`);
		const asked = proposal.questions.some((q) => q.field === said.field);
		added.push({
			id: "",
			field: said.field,
			text: said.words,
			quote: null,
			origin: asked ? "answered" : "added",
			...said.field === "rhetoric" ? { anchor: {
				description: "",
				requires_source_quote: options.needsSourceQuote === true
			} } : {}
		});
	}
	const keptInOrder = [...kept.entries()].sort((a, b) => a[0] - b[0]);
	return {
		entries: [...keptInOrder.map((e) => e[1]), ...added].map((entry, i) => ({
			...entry,
			id: `f${i + 1}`
		})),
		questions: proposal.questions.map((q) => ({
			...q,
			answered: added.some((entry) => entry.field === q.field)
		})),
		picked: keptInOrder.map(([at], i) => ({
			...contentPick(proposal.entries[at].text),
			entry: `f${i + 1}`
		}))
	};
}
/**
* `bungo feel --relayed-from <where> --verbatim <words>`: what the person
* said about the round, passed on word for word by the agent they talk to.
* It is recorded as theirs and counts exactly like words typed at a
* terminal: it moves the loop on, it goes into the voice log, and what it
* comes down to can become a principle.
*
* It is two commands, like the two sittings at a terminal:
*   the words     `--verbatim` holds how the round reads; `--direction` the
*                 direction they chose. The extractor then proposes entries,
*                 which are printed for the agent to read back.
*   the entries   `--keep-text`, `--edit-text`, `--add` or `--no-entries`
*                 hold what the person decided about them, each entry named
*                 by its text as it was read back, and `--verbatim` the words
*                 in which they said so. An entry that is not named is dropped.
* A replay nobody confirmed is settled the same way, with
* `--replayed-words mine` or `not-mine`.
*/
async function feelRelayed(deps, project, storyId, options, relay) {
	let story = loadStory(project, storyId);
	const layers = loadLayers(project, story);
	const cap = reviewLoopCap(layers)?.max_rounds ?? null;
	const latest = draftState(story, cap).latest;
	if (!latest) throw notReady("no_draft", `Nothing has been drafted for story "${storyId}" yet. Write a round first: bungo draft --story ${storyId}`);
	const source = relayedSource(relay.from, relay.words);
	const extractor = extractorOrWhy(project, layers);
	const deciding = (options.keepText ?? []).length > 0 || (options.editText ?? []).length > 0 || (options.add ?? []).length > 0 || options.noEntries === true;
	const entryFlags = FEEL_ENTRY_FLAGS;
	const again = `bungo feel --story ${storyId} --relayed-from "${relay.from}" --verbatim "<the words in which they answered>"`;
	const done = (exit, data, lines) => {
		const after = draftState(story, cap);
		return {
			exit,
			data: {
				story: storyId,
				relayed: true,
				revision: story.revision,
				draft: {
					rounds: after.rounds.length,
					next: after.next
				},
				...data
			},
			text: [
				...lines,
				compoundingLine(project, layers),
				...recurrenceLines(project)
			]
		};
	};
	const filedLines = (filed, round) => {
		const points = filed.logged.filter((e) => isAccumulating(e.kind));
		const entries = filed.record.entries;
		return recorded([
			`${entries.length} entr${entries.length === 1 ? "y" : "ies"} the person confirmed${entries.length > 0 ? ` (${entryCounts(entries)})` : ""}, for round ${round} of story ${storyId}, ${sourceText(source)}`,
			...entries.map((entry) => `  ${entrySummary(entry)}`),
			...points.length > 0 ? [`${points.length} of them (${[...new Set(points.map((e) => e.kind))].join(", ")}) in the project's voice log`] : []
		], []);
	};
	const replayed = unconfirmedReplays(story)[0];
	if (replayed) {
		const said = replayed.source.kind === "replay" ? replayed.source.said_at : "";
		const earlier = feedbackOf(story, replayed.id);
		const proposal = {
			entries: earlier?.entries ?? [],
			questions: (earlier?.questions ?? []).filter((q) => !q.answered),
			run: null,
			filed: earlier?.extraction ?? null
		};
		const answer = options.replayedWords?.trim().toLowerCase();
		if (answer !== "mine" && answer !== "not-mine") throw notReady("replay_unconfirmed", [
			`Words about round ${replayed.round} of story "${storyId}" were replayed from "${said}" and the person has not confirmed them. That comes first. Show them the words and what was taken from them, and ask whether the words are theirs:`,
			...replayed.words.split("\n").map((line) => `  > ${line}`),
			...readBackLines(proposal),
			`Then relay their answer: ${again} --replayed-words mine   with ${entryFlags}`,
			`  or, when they say the words are not theirs: ${again} --replayed-words not-mine`,
			"Nothing was recorded."
		].join("\n"));
		if (answer === "not-mine") {
			const set = fileFeedback(deps, project, storyId, replayed, {
				run: null,
				filed: earlier?.extraction ?? null
			}, {
				status: "disowned",
				entries: [],
				questions: [],
				source,
				...earlier ? { confirms: earlier.id } : {}
			});
			story = set.story;
			return done(0, { feedback: set.record }, [...recorded([`the replayed words about round ${replayed.round} are not the person's (${sourceText(source)}); they are set aside`], []), `Next: ${nextAfterFeel(storyId, draftState(story, cap), false)}`]);
		}
		if (!deciding) throw configError("entries_undecided", `The person says the replayed words are theirs. Say in the same command what they decided about the entries taken from them: ${entryFlags}. Nothing was recorded.`);
		const went = relayedEntries(proposal, options, `${again}   with ${entryFlags}`);
		const filed = fileFeedback(deps, project, storyId, replayed, proposal, {
			status: "confirmed",
			entries: went.entries,
			questions: went.questions,
			source,
			...earlier ? { confirms: earlier.id } : {},
			confirmation: relay.words,
			picked: went.picked
		});
		story = filed.story;
		return done(0, {
			reaction: replayed,
			feedback: filed.record
		}, [
			...recorded([`the words replayed from "${said}" are the person's own, ${sourceText(source)}`], []),
			...filedLines(filed, replayed.round),
			`Next: ${nextAfterFeel(storyId, draftState(story, cap), went.entries.length > 0)}`
		]);
	}
	if (options.replayedWords !== void 0) throw configError("no_replay_to_confirm", `Story "${storyId}" has no replayed words waiting to be confirmed. Nothing was recorded.`);
	const loop = draftState(story, cap);
	const open = loop.reaction;
	if (deciding) {
		if (!open || !fromPerson(open.source) || feedbackOf(story, open.id) !== null) {
			const held = heldUndecided(project, story);
			const named = held.length === 1 ? held[0].run_id : "<run id>";
			throw notReady("no_entries_to_decide", [`No words of the person about round ${latest.round} are waiting for their entries to be decided${loop.acceptance ? `: the piece is accepted (variant ${loop.acceptance.variant} of round ${latest.round}), and its latest words were answered or set aside before that` : ""}. Nothing was recorded.`, ...held.length > 0 ? [
				`What an agent proposed for earlier words of the person is still held, and nobody decided it:`,
				...heldRunLines(story, held),
				`Name the run to decide its entries (this does not reopen the piece): bungo feel --story ${storyId} --run ${named} --relayed-from "${relay.from}" --verbatim "<the words in which they answered>" with ${FEEL_ENTRY_FLAGS}`,
				`  or, when the person says to set it aside: bungo feel --story ${storyId} --run ${named} --drop --relayed-from "${relay.from}" --verbatim "<the words in which they said so>"`
			] : [loop.acceptance ? `No held proposal of bungo feel waits for this story either. To reopen the piece, relay what should change: bungo feel --story ${storyId} ${RELAY_HINT}` : `Record how the round reads first: bungo feel --story ${storyId} ${RELAY_HINT}`]].join("\n"), { held_runs: held.map(heldRunItem) });
		}
		const proposal = "missing" in extractor ? {
			entries: [],
			questions: [],
			run: null,
			filed: null
		} : await runExtraction(deps, project, story, layers, open, extractor, again);
		const went = relayedEntries(proposal, options, `${again}   with ${entryFlags}`);
		const filed = fileFeedback(deps, project, storyId, open, proposal, {
			status: "confirmed",
			entries: went.entries,
			questions: went.questions,
			source,
			confirmation: relay.words,
			picked: went.picked
		});
		story = filed.story;
		return done(0, {
			reaction: open,
			feedback: filed.record
		}, [...filedLines(filed, open.round), `Next: ${nextAfterFeel(storyId, draftState(story, cap), went.entries.length > 0)}`]);
	}
	const content = readRound(project, latest, story);
	const direction = parseDirection(options.direction ?? "", content.review.directions);
	const at = deps.now().toISOString();
	const record = {
		type: "reaction",
		id: `reaction-r${latest.round}-${deps.randomHex(8)}`,
		stage: "copy",
		draft: latest.id,
		round: latest.round,
		words: relay.words,
		direction,
		source,
		recorded_at: at
	};
	story = appendRecords(project, storyId, story.revision, [record]);
	const entry = {
		id: `vl-${deps.randomHex(8)}`,
		kind: "reaction",
		direction: directionLabel(direction),
		words: relay.words,
		origin: {
			run_id: latest.runs.find((r) => r.step === "write")?.run_id ?? "",
			ref: `story/${storyId}/${record.id}`,
			story: storyId,
			round: latest.round
		},
		confirmation: sourceText(source),
		source,
		recorded_at: at
	};
	const log = {
		schema: "bungo-voice-log/v1",
		entries: [...loadSetup(project).voiceLog, entry]
	};
	writeJson(setupFiles(project).voiceLog, log);
	const wordsRecorded = recorded([
		`the person's reaction to round ${latest.round} of story ${storyId} (${record.id}, revision ${story.revision}), ${sourceText(source)}: "${brief(relay.words, 200)}"`,
		`direction for the next round: ${direction.from === "reviewer" ? `${direction.label} (offered by the reviewer)` : direction.from === "person" ? `"${brief(direction.words)}" (their own)` : "none; their words are the direction"}`,
		`the same words in the project's voice log (${SETUP_REL}/voice-log.json)`
	], []);
	const data = {
		reaction: record,
		voice_log_entry: entry.id
	};
	const withTerms = async (exit, got, lines) => {
		const terms = await reframeAfterFeel(deps, project, story, layers, record, { from: relay.from });
		story = terms.story;
		return done(exit, {
			...got,
			...terms.data
		}, beforeNext(lines, terms.lines));
	};
	if ("missing" in extractor) return await withTerms(0, {
		...data,
		feedback: null,
		proposal: null
	}, [
		...wordsRecorded,
		`Hint: ${extractor.missing}`,
		`Next: ${nextAfterFeel(storyId, draftState(story, cap), false)}`
	]);
	deps.progress("Reading the words for what they come down to. An agent proposes; the person decides. This takes a few minutes.");
	try {
		const proposal = await runExtraction(deps, project, story, layers, record, extractor, again);
		return await withTerms(0, {
			...data,
			feedback: null,
			proposal: {
				entries: proposal.entries,
				questions: proposal.questions,
				items: readBackItems(proposal)
			}
		}, [
			...wordsRecorded,
			proposal.entries.length > 0 ? `An agent read the words and proposes ${proposal.entries.length} entr${proposal.entries.length === 1 ? "y" : "ies"}. Nothing counts until the person keeps it. Read these back to them, each with their own words next to it. ${BY_TEXT}` : "An agent read the words and proposes no entry.",
			...readBackLines(proposal),
			`Next: relay what they decide, with the words in which they said so: ${again}   with ${entryFlags}`,
			"  An entry you do not name is dropped. A `?` line is a question for them: relay an answer with --add \"<field>=<their words>\".",
			`  or write the next round from the words alone: bungo draft --story ${storyId}`
		]);
	} catch (error) {
		if (!(error instanceof BungoError)) throw error;
		return await withTerms(3, {
			...data,
			feedback: null,
			proposal: null,
			entries_problem: error.code
		}, [
			...wordsRecorded,
			`No entries were proposed: ${error.message}`,
			`Next: write the next round from the words alone: bungo draft --story ${storyId}`,
			`  or have the words read again and relay what the person decides: ${again}   with ${entryFlags}`
		]);
	}
}
const FEEL_ENTRY_FLAGS = "--keep-text \"<the entry's text>\", --edit-text \"<the entry's text>=<their words>\", --add \"<field>=<their words>\" or --no-entries";
/**
* Held runs of the extractor for this story whose proposal nobody decided:
* the person's words are on record, an agent proposed what they come down
* to, and no feedback record answers it. Replays are settled another way.
*/
function heldUndecided(project, story) {
	return listFeelRuns(project, story.id).filter((run) => {
		if (run.state !== "held" || run.feedback_record !== void 0) return false;
		const reaction = reactionById(story, run.reaction);
		return reaction !== null && fromPerson(reaction.source) && feedbackOf(story, reaction.id) === null;
	});
}
function reactionById(story, id) {
	return story.records.find((r) => r.type === "reaction" && r.id === id) ?? null;
}
function heldRunItem(run) {
	return {
		run_id: run.run_id,
		round: run.round,
		reaction: run.reaction
	};
}
/** One line per held run: its id, the round and the words it read. */
function heldRunLines(story, runs) {
	return runs.map((run) => {
		const words = reactionById(story, run.reaction)?.words ?? "";
		return `  run ${run.run_id}: round ${run.round}, the words "${brief(words, 120)}"`;
	});
}
/** What a run is, for a refusal that says it is not a held run of `bungo feel`. */
function runKind(run) {
	if (isSetupRun(run)) return `a setup run (${run.task}), which belongs to no story`;
	if (isDraftRun(run)) return `the ${run.step} step of draft round ${run.round} of story "${run.story}"`;
	if (isFeelRun(run)) return `a run of bungo feel for story "${run.story}"`;
	if (isReframeRun(run)) return `a run of bungo reframe for story "${run.story}"`;
	return `the ${run.role} of stage ${run.stage} of story "${run.story}"`;
}
/**
* The held run `--run` names, checked: it exists, it is the extractor's run
* for this story, it read the person's own words, nobody decided it, and its
* result is still the one the host froze. Each failure has its own code.
*/
function heldFeelRun(project, story, runId) {
	const held = heldUndecided(project, story);
	const waiting = held.length > 0 ? [`Held runs of bungo feel for story "${story.id}" that nobody decided:`, ...heldRunLines(story, held)] : [`No held run of bungo feel waits for a decision in story "${story.id}".`];
	const refuse = (code, why) => {
		throw configError(code, [
			why,
			...waiting,
			"Nothing was recorded."
		].join("\n"), {
			run: runId,
			held_runs: held.map(heldRunItem)
		});
	};
	if (!exists(stateFile(project, runId))) refuse("unknown_run", `No run "${runId}" in this project.`);
	const run = loadAnyRun(project, runId);
	const notHeld = (why) => refuse("run_not_held_feel", `Run "${runId}" is not a held run of bungo feel for story "${story.id}": ${why}. --run takes a run that holds what an agent proposed for the person's words.`);
	if (!isFeelRun(run)) return notHeld(`it is ${runKind(run)}`);
	if (run.story !== story.id) return notHeld(`it read words about story "${run.story}"; name that story with --story`);
	const reaction = reactionById(story, run.reaction);
	if (!reaction) return notHeld(`the words it read (${run.reaction}) are no longer on the ledger`);
	if (!fromPerson(reaction.source)) return notHeld(`it read words that were replayed, and whether they are the person's is settled first: bungo feel --story ${story.id} ${RELAY_HINT} --replayed-words mine|not-mine`);
	const filed = feedbackOf(story, reaction.id);
	if (filed || run.feedback_record !== void 0 || run.state === "adopted" || run.state === "dropped") refuse("run_already_decided", filed ? `What run "${runId}" proposed was decided already: ${filed.id}, ${filed.status === "dropped" ? "set aside" : filed.status === "confirmed" ? `${filed.entries.length} entr${filed.entries.length === 1 ? "y" : "ies"} kept` : filed.status}, recorded ${filed.recorded_at}. A decision is recorded once.` : `What run "${runId}" proposed was decided already (${run.state}${run.feedback_record !== void 0 ? `, ${run.feedback_record}` : ""}). A decision is recorded once.`);
	if (run.state !== "held") return notHeld(IN_FLIGHT.includes(run.state) ? `it is still at work (${run.state}); collect it first: bungo collect --run ${runId}` : `it handed in nothing that can be decided (${run.state})`);
	const frozen = frozenDir(project, runId);
	if (run.tree_sha256 === void 0 || candidateDigest(scanDir(frozen)) !== run.tree_sha256) throw conflict("evidence_changed", `The host's frozen copy of what run "${runId}" proposed no longer matches its recorded digest. It will not be used. Nothing was recorded.`);
	return {
		run,
		frozen,
		reaction
	};
}
/**
* `bungo feel --run <id>`: the person decides what one held run of the
* extractor proposed, or with `--drop` sets it aside, typed at a terminal or
* relayed word for word. It names its run, so it works whatever the loop is
* doing, also after the piece was accepted. It records a feedback record and
* nothing else: no reaction, so the accepted variant stays accepted and no
* round is opened. What the person keeps counts for later pieces, through
* the voice log, as every confirmed entry does.
*/
async function feelHeldRun(deps, project, storyId, options) {
	const deciding = (options.keepText ?? []).length > 0 || (options.editText ?? []).length > 0 || (options.add ?? []).length > 0 || options.noEntries === true;
	const drop = options.drop === true;
	if (drop && (deciding || options.needsSourceQuote === true)) throw configError("drop_with_entries", "--drop sets a proposal aside and records no entry, so it does not take --keep-text, --edit-text, --add, --no-entries or --needs-source-quote. To decide the entries instead, leave out --drop. Nothing was recorded.");
	const reactionFlags = [
		["--direction", options.direction],
		["--replay", options.replay],
		["--replay-source", options.replaySource],
		["--replayed-words", options.replayedWords]
	].filter(([, value]) => value !== void 0).map(([flag]) => flag);
	if (reactionFlags.length > 0) throw configError("run_takes_no_reaction", `--run and --drop decide a proposal an agent already made; they record no new reaction, so they do not take ${reactionFlags.join(", ")}. Nothing was recorded.`);
	let story = loadStory(project, storyId);
	if (options.run === void 0) {
		const held = heldUndecided(project, story);
		throw configError("drop_needs_run", [
			"--drop sets aside what one held run of bungo feel proposed: name it with --run <run id>.",
			...held.length > 0 ? [`Held runs of story "${storyId}" that nobody decided:`, ...heldRunLines(story, held)] : [`No held run of bungo feel waits for a decision in story "${storyId}".`],
			"Nothing was recorded."
		].join("\n"), { held_runs: held.map(heldRunItem) });
	}
	const runId = options.run;
	const template = `bungo feel --story ${storyId} --run ${runId} ${RELAY_HINT}`;
	const action = drop ? "Setting aside what an agent proposed" : "Recording what the person's words come down to";
	const relay = relayed(deps, options, action, template);
	if (!relay) requirePerson(deps.human, deps.env, action, drop ? `${template} --drop` : `${template} with ${FEEL_ENTRY_FLAGS}`);
	const { run, frozen, reaction } = heldFeelRun(project, story, runId);
	if (relay && !drop && !deciding) throw configError("entries_undecided", `Say what the person decided about the entries run ${runId} proposed: ${FEEL_ENTRY_FLAGS}, or --drop when they set them aside. Nothing was recorded.`);
	const layers = loadLayers(project, story);
	const cap = reviewLoopCap(layers)?.max_rounds ?? null;
	const proposal = {
		...extractionOf(readCandidateJson(frozen, "feedback.json"), reaction.words),
		run: {
			run,
			frozen
		},
		filed: null
	};
	const source = relay ? relayedSource(relay.from, relay.words) : HUMAN_SOURCE;
	const what = `what run ${runId} proposed for the words about round ${reaction.round} ("${brief(reaction.words, 120)}")`;
	let filed;
	if (drop) filed = fileFeedback(deps, project, storyId, reaction, proposal, {
		status: "dropped",
		entries: [],
		questions: [],
		source,
		words: relay ? relay.words : await confirm(deps.human, [`set aside ${what}; no entry of it is kept, and your words stay on record as they are`], "feedback_declined")
	});
	else {
		let went;
		let confirmation;
		if (relay) {
			went = relayedEntries(proposal, options, `${template}   with ${FEEL_ENTRY_FLAGS}`);
			confirmation = relay.words;
		} else {
			heading(deps.human, `What your words come down to. Story ${storyId}, round ${reaction.round}`, [`Your words: "${brief(reaction.words, 160)}"`, proposal.entries.length > 0 ? `Run ${runId} proposes ${proposal.entries.length} entr${proposal.entries.length === 1 ? "y" : "ies"}. Nothing counts until you keep it. This does not reopen the piece.` : `Run ${runId} proposes no entry. You can add your own.`]);
			went = await goThroughEntries(deps, proposal);
			confirmation = await confirm(deps.human, went.entries.length > 0 ? went.entries.map(entrySummary) : ["no entry; your words stand as they are"], "feedback_declined");
		}
		filed = fileFeedback(deps, project, storyId, reaction, proposal, {
			status: "confirmed",
			entries: went.entries,
			questions: went.questions,
			source,
			confirmation,
			...went.picked !== void 0 ? { picked: went.picked } : {}
		});
	}
	story = filed.story;
	const after = draftState(story, cap);
	const entries = filed.record.entries;
	const points = filed.logged.filter((e) => isAccumulating(e.kind));
	const stands = after.next === "accepted" ? [`This does not reopen story ${storyId}: variant ${after.acceptance?.variant ?? ""} of round ${after.rounds.length} stays accepted, and no round is written from it.${drop ? "" : " What was kept counts for later pieces."}`] : [];
	return {
		exit: 0,
		data: {
			story: storyId,
			...relay ? { relayed: true } : {},
			run: runId,
			revision: story.revision,
			draft: {
				rounds: after.rounds.length,
				next: after.next
			},
			reaction,
			feedback: filed.record
		},
		text: [
			...recorded(drop ? [`the person set aside ${what}, ${sourceText(source)}; no entry is kept (${filed.record.id})`] : [
				`${entries.length} entr${entries.length === 1 ? "y" : "ies"} the person confirmed${entries.length > 0 ? ` (${entryCounts(entries)})` : ""} from run ${runId}, for round ${reaction.round} of story ${storyId}, ${sourceText(source)} (${filed.record.id})`,
				...entries.map((entry) => `  ${entrySummary(entry)}`),
				...points.length > 0 ? [`${points.length} of them (${[...new Set(points.map((e) => e.kind))].join(", ")}) in the project's voice log`] : []
			], []),
			...stands,
			`Next: ${nextAfterFeel(storyId, after, !drop && entries.length > 0)}`,
			compoundingLine(project, layers),
			...recurrenceLines(project)
		]
	};
}
/** The banner a replay carries wherever it is printed. */
function replayBanner(file, source) {
	return [
		"!! REPLAY: these words were NOT typed at this terminal.",
		`!! They were read from ${file} and are recorded as said at: "${source}".`,
		"!! bungo cannot check that. A replay is never the person's confirmation: the next round may be",
		"!! written from it, marked as replayed, and nothing else follows from it until they confirm it."
	];
}
/**
* `bungo feel --replay <file> --replay-source <where>`: record what a person
* already said somewhere else, labelled as a replay.
*
* A person's words are recorded only from a person at a terminal; this is
* the one, narrow exception, for words they did say, elsewhere. It records
* the reaction with a replay source, never a human one; it runs the
* extractor and keeps what it proposes as `unconfirmed-replay`; it puts
* nothing in the voice log, so it never counts towards a principles update;
* and it cannot follow another replay nobody confirmed, so a story is never
* written round after round without the person at a terminal.
*/
async function feelReplay(deps, project, storyId, options) {
	requireHost(deps.env, "Replaying what a person said");
	const said = options.replaySource?.trim() ?? "";
	if (options.replay === void 0 || said === "") throw configError("replay_needs_source", "A replay needs both the file and where the person said it: bungo feel --story <id> --replay <file> --replay-source \"<where it was said>\".");
	const file = path.resolve(deps.cwd, options.replay);
	if (!exists(file) || !fs.statSync(file).isFile()) throw configError("replay_missing", `There is no file "${options.replay}" to replay.`);
	if (fs.statSync(file).size > MAX_REPLAY_BYTES) throw configError("replay_too_large", `"${options.replay}" is larger than ${MAX_REPLAY_BYTES / 1024} kB; a replay is what a person said about one round.`);
	const words = fs.readFileSync(file, "utf8");
	if (words.trim() === "") throw configError("replay_empty", `"${options.replay}" is empty. Nothing was recorded.`);
	let story = loadStory(project, storyId);
	const layers = loadLayers(project, story);
	const cap = reviewLoopCap(layers)?.max_rounds ?? null;
	const loop = draftState(story, cap);
	const latest = loop.latest;
	if (!latest) throw notReady("no_draft", `Nothing has been drafted for story "${storyId}" yet. Write a round first: bungo draft --story ${storyId}`);
	const digest = sha256(words);
	const rejected = story.records.filter((r) => r.type === "reaction" && r.source.kind === "replay" && disowned(story, r.id));
	if (rejected.some((r) => r.source.kind === "replay" && r.source.file_sha256 === digest)) throw notReady("replay_disowned", `The person said that these words are not theirs. They are not replayed again. What they think of round ${latest.round} is theirs to say: bungo feel --story ${storyId}`);
	if (rejected.some((r) => r.draft === latest.id)) throw notReady("replay_disowned", `The person set a replay about round ${latest.round} aside. This round takes only what they say themselves: bungo feel --story ${storyId}`);
	const pending = unconfirmedReplays(story);
	const last = pending[pending.length - 1];
	const same = last !== void 0 && last.source.kind === "replay" && last.source.file_sha256 === digest && last.draft === latest.id ? last : null;
	const taken = same ? feedbackOf(story, same.id) : null;
	const resumed = same && taken === null ? same : null;
	if (same && taken) return {
		exit: 0,
		data: {
			story: storyId,
			replay: true,
			reaction: same,
			feedback: taken,
			revision: story.revision,
			draft: {
				rounds: loop.rounds.length,
				next: loop.next
			}
		},
		text: [
			`This replay is already on record for round ${same.round} of story ${storyId}, with ${taken.entries.length} unconfirmed entr${taken.entries.length === 1 ? "y" : "ies"}. Nothing was recorded again.`,
			`Next: bungo draft --story ${storyId}   (the round is written from the replay, marked as replayed and unconfirmed)`,
			`Next, the person: bungo feel --story ${storyId}   (they confirm, reword or set aside what was replayed; at a terminal, or relayed with --replayed-words mine|not-mine)`
		]
	};
	if (pending.length > 0 && !resumed) {
		const earlier = pending[0];
		throw notReady("replay_unconfirmed", `Feedback on round ${earlier.round} of story "${storyId}" was already replayed${earlier.source.kind === "replay" ? ` (from "${earlier.source.said_at}")` : ""}, and the person has not confirmed it. A second replay is refused, so a story is never written round after round without the person: they confirm the first one, or set it aside, with \`bungo feel --story ${storyId}\`, at a terminal or relayed with --replayed-words.`);
	}
	if (!resumed && loop.next !== "feel") throw notReady("replay_not_waiting", loop.next === "accepted" ? `The person accepted round ${latest.round} of story "${storyId}". A replay does not reopen it; they do, with \`bungo feel --story ${storyId}\`.` : `Round ${latest.round} of story "${storyId}" already has what the person said about it. A replay does not take the place of that.`);
	const source = resumed?.source.kind === "replay" ? resumed.source : {
		kind: "replay",
		channel: "file",
		said_at: said,
		file_sha256: digest,
		recorded_by: "bungo-host"
	};
	const banner = [...replayBanner(options.replay, source.said_at), ...source.said_at !== said ? [`!! This replay is already on record as said at "${source.said_at}". That stays; "${said}" was not recorded.`] : []];
	for (const line of banner) deps.progress(line);
	const reaction = resumed ?? {
		type: "reaction",
		id: `reaction-r${latest.round}-${deps.randomHex(8)}`,
		stage: "copy",
		draft: latest.id,
		round: latest.round,
		words,
		direction: { from: "none" },
		source,
		recorded_at: deps.now().toISOString()
	};
	if (!resumed) story = appendRecords(project, storyId, story.revision, [reaction]);
	const wordsRecorded = [`Recorded as a REPLAY, not as typed: the words about round ${latest.round} of story ${storyId}, exactly as the file has them.`, "Not recorded: any confirmation, any choice of direction, anything in the voice log."];
	const next = [`Next: bungo draft --story ${storyId}   (the round is written from the replay, marked as replayed and unconfirmed)`, `Next, the person: bungo feel --story ${storyId}   (they confirm, reword or set aside what was replayed; at a terminal, or relayed with --replayed-words mine|not-mine)`];
	const result = (exit, feedback, lines) => ({
		exit,
		data: {
			story: storyId,
			replay: true,
			reaction,
			feedback,
			revision: story.revision,
			draft: {
				rounds: loop.rounds.length,
				next: draftState(story, cap).next
			}
		},
		text: [
			...banner,
			...wordsRecorded,
			...lines,
			...next
		]
	});
	const extractor = extractorOrWhy(project, layers);
	if ("missing" in extractor) return result(0, null, [extractor.missing]);
	try {
		const proposal = await runExtraction(deps, project, story, layers, reaction, extractor, `bungo feel --story ${storyId} --replay ${options.replay} --replay-source "${source.said_at}"`);
		const filed = fileFeedback(deps, project, storyId, reaction, proposal, {
			status: "unconfirmed-replay",
			entries: proposal.entries,
			questions: proposal.questions.map((q) => ({
				...q,
				answered: false
			})),
			source
		});
		story = filed.story;
		return result(0, filed.record, [
			`Recorded as UNCONFIRMED (replay): ${proposal.entries.length} entr${proposal.entries.length === 1 ? "y" : "ies"} an agent took from those words${proposal.entries.length > 0 ? ` (${entryCounts(proposal.entries)})` : ""}. Nobody confirmed them.`,
			...proposal.entries.map((entry) => `  ${entrySummary(entry)}`),
			...proposal.questions.length > 0 ? [`${proposal.questions.length} field(s) came back empty; the person is asked about them when they confirm.`] : []
		]);
	} catch (error) {
		if (!(error instanceof BungoError)) throw error;
		return result(3, null, [`No entries were taken from the words: ${error.message}`, "The same replay command picks the earlier replay up and records nothing twice."]);
	}
}
const REFRAME_KEYS_TEXT = REFRAME_ROUTE_KEYS.map((key) => `"${key}"`).join(", ");
/**
* The reframer the project set up, or why there is none. Its route is its
* own, else the extractor's (D-27); bungo picks no model, so with none of
* those keys set it is not dispatched.
*/
function reframerSetup(project, layers, options = {}) {
	const lock = loadLock(project);
	const composition = composeReframer(layers, lockedInfo(lock), options);
	if (!composition.route) return {
		placeholder: composition.route_placeholder !== void 0,
		missing: composition.route_placeholder !== void 0 ? `The reframer's route is still a placeholder (${composition.route_placeholder} in ${RULES_DIR}/layers/), so no terms were proposed. Fill in kind, model and effort; bungo does not pick a model.` : `No route is configured for the reframer, so no terms were proposed. bungo looks up ${REFRAME_KEYS_TEXT} under "routing" in the rules layers, in that order: add "${FEEL_SCOPE}.${REFRAME_ROLE}", or route the extractor. bungo does not pick a model.`
	};
	adapterFor(composition.route.kind);
	const { skills, sources } = lockedPersonaSkills(project, lock, composition.skills.map((skill) => skill.id));
	return {
		route: {
			kind: composition.route.kind,
			model: composition.route.model,
			effort: composition.route.effort
		},
		route_key: composition.route_key ?? `feel.reframer`,
		skills,
		composition: composition.sha256,
		lock,
		sources
	};
}
/** The same, for `feel`: the person's words are recorded first and never held up by how the reframer is set up. */
/**
* The same, for the run after `feel`: only the reframer's own route starts
* it (an opt-in of the project's; the extractor's route does not), and the
* person's words are recorded first and never held up by how it is set up.
*/
function reframerOrWhy(project, layers) {
	try {
		return reframerSetup(project, layers, { fallback: false });
	} catch (error) {
		if (!(error instanceof BungoError)) throw error;
		return {
			placeholder: layers.some((layer) => [`${FEEL_SCOPE}.${REFRAME_ROLE}`, REFRAME_ROLE].some((key) => layer.routing?.[key] !== void 0)),
			missing: `The reframer could not be set up, so no terms were proposed: ${error.message}`
		};
	}
}
function feelWords(reaction) {
	const from = {
		kind: "feel",
		reaction: reaction.id,
		round: reaction.round
	};
	const parts = [{
		part: "words",
		text: reaction.words
	}];
	return {
		from,
		parts,
		sha256: wordsSha256(from, parts),
		label: `what the person said about round ${reaction.round} (${reaction.id})`,
		round: reaction.round
	};
}
/**
* The words `bungo reframe` reads, from the record only: the latest reaction
* of the person's, the goal's answers, or a direction note attached as
* material. Nothing the agent that runs the command passes in is read.
*/
function reframeWordsOf(project, story, layers, from, material) {
	if (material !== void 0 && from !== "direction") throw configError("material_needs_direction", "--material names a direction note attached to the story; it goes with --from direction. Nothing was read.");
	const rounds = draftState(story, null).rounds.length;
	switch (from) {
		case "feel": {
			const loop = draftState(story, reviewLoopCap(layers)?.max_rounds ?? null);
			const reaction = loop.reaction;
			if (!reaction) {
				const last = story.records.filter((r) => r.type === "reaction").at(-1);
				if (last && loop.latest && last.draft === loop.latest.id && disowned(story, last.id)) throw notReady("replay_disowned", `The latest words about round ${last.round} of story "${story.id}" were replayed, and the person said they are not theirs; they are not reframed. Reframe the goal (--from goal) or a direction note (--from direction), or record what the person does say: bungo feel --story ${story.id}. Nothing was started.`);
				const any = last !== void 0;
				throw notReady(any ? "no_open_reaction" : "no_words", any ? `No reaction of the person's waits for the next round of story "${story.id}": ${loop.next === "accepted" ? "the piece is accepted" : `round ${loop.latest?.round ?? 0} was written after the last one`}, so terms for those words would reach no round. Reframe the goal (bungo reframe --story ${story.id} --from goal) or a direction note (--from direction), or record how the latest round reads first (bungo feel --story ${story.id}). Nothing was started.` : `Story "${story.id}" has no reaction of the person's yet. Record how a round reads first (bungo feel --story ${story.id}), or reframe the goal: bungo reframe --story ${story.id} --from goal. Nothing was started.`);
			}
			if (!fromPerson(reaction.source)) {
				if (!feedbackConfirmed(feedbackOf(story, reaction.id))) throw notReady("replay_unconfirmed", `The latest words about round ${reaction.round} of story "${story.id}" were replayed and nobody confirmed them; replayed words are not reframed. Have the person confirm them first: bungo feel --story ${story.id}. Nothing was started.`);
			}
			return feelWords(reaction);
		}
		case "goal": {
			const goal = draftGoal(story, loadSetup(project));
			const source = {
				kind: "goal",
				goal: goal.id,
				from: goal.from
			};
			const parts = GOAL_QUESTIONS.map((q) => ({
				part: q,
				text: goal.answers[q]
			}));
			return {
				from: source,
				parts,
				sha256: wordsSha256(source, parts),
				label: goal.from === "story" ? `the goal of story ${story.id} (${goal.id})` : "the project's default goal, which this story is written for",
				round: rounds
			};
		}
		case "direction": {
			const notes = resolveMaterial(project, story, layers, false).filter((m) => m.kind === DIRECTION_KIND);
			const listed = notes.map((m) => `  ${m.name} (${m.sha256.slice(0, 12)})`);
			if (notes.length === 0) throw notReady("no_direction", `Story "${story.id}" has no material of the kind "${DIRECTION_KIND}". A note of the person's about the piece is attached with: bungo story add-material --story ${story.id} <file> --kind ${DIRECTION_KIND}. Nothing was started.`);
			const named = material !== void 0 ? notes.find((m) => m.name === material) : notes.length === 1 ? notes[0] : void 0;
			if (!named) throw configError(material !== void 0 ? "unknown_direction" : "direction_ambiguous", [
				material !== void 0 ? `Story "${story.id}" has no direction note named "${material}".` : `Story "${story.id}" has ${notes.length} direction notes; name one with --material <name>.`,
				"Its direction notes:",
				...listed,
				"Nothing was started."
			].join("\n"), { directions: notes.map((m) => m.name) });
			const source = {
				kind: "direction",
				material: named.name,
				sha256: named.sha256
			};
			const parts = [{
				part: named.name,
				text: fs.readFileSync(named.file, "utf8")
			}];
			return {
				from: source,
				parts,
				sha256: wordsSha256(source, parts),
				label: `the direction note "${named.name}"`,
				round: rounds
			};
		}
	}
}
/** How a reframe of these words is asked for again, with the flags that name them. */
function reframeFromFlags(words) {
	return words.from.kind === "direction" ? `--from direction --material ${words.from.material}` : `--from ${words.from.kind}`;
}
/** The contract of a reframer run: every quote is looked up in the words the host handed out. */
function reframeCollectSpec(run) {
	return {
		required: ["reframe.json"],
		optional: ["notes.md"],
		contract: (candidateDir) => validateReframeProposal(readCandidateJson(candidateDir, "reframe.json"), { parts: run.parts }),
		environment: () => []
	};
}
function readHeldReframe(held) {
	return {
		...held,
		proposal: proposalOf(readCandidateJson(held.frozen, "reframe.json"), held.run.parts)
	};
}
/**
* Have the reframer read one set of the person's words, in the foreground,
* with the same launch, first-output check and wait as any other run. A
* result already held for the same inputs, and not yet decided, is reused;
* a run still at work is picked up.
*/
async function runReframe(deps, project, story, layers, words, reframer, again) {
	const talk = {
		tag: "reframe",
		what: "reframer",
		again,
		kept: "the person's words are on record and are not asked for again",
		rejected: "reframe_rejected"
	};
	const wordsDoc = `${JSON.stringify({
		schema: "bungo-reframe-words/v1",
		from: words.from,
		parts: words.parts
	}, null, 2)}\n`;
	const bankDoc = `${JSON.stringify({
		schema: "bungo-term-bank/v1",
		categories: TERM_CATEGORIES,
		terms: TERM_BANK
	}, null, 2)}\n`;
	const texts = [{
		to: "packet/inputs/words.json",
		text: wordsDoc
	}, {
		to: "packet/inputs/terms.json",
		text: bankDoc
	}];
	const inputs = [{
		name: "words",
		path: "packet/inputs/words.json",
		sha256: sha256(wordsDoc)
	}, {
		name: "terms",
		path: "packet/inputs/terms.json",
		sha256: sha256(bankDoc)
	}];
	const topic = storyBrief(layers).topic ?? story.topic ?? null;
	const genre = packetGenre(resolveGenre(layers));
	const digest = digestJson({
		from: words.from,
		words: words.sha256,
		inputs: inputs.map((i) => ({
			name: i.name,
			sha256: i.sha256
		})),
		composition: reframer.composition,
		route: reframer.route,
		topic,
		genre
	});
	const key = sourceKey(words.from);
	const earlier = listReframeRuns(project, story.id).filter((r) => sourceKey(r.from) === key);
	const reusable = earlier.findLast((r) => r.state === "held" && r.tree_sha256 !== void 0 && r.inputs_sha256 === digest && r.reframe_record === void 0);
	if (reusable) {
		const frozen = frozenDir(project, reusable.run_id);
		if (candidateDigest(scanDir(frozen)) === reusable.tree_sha256) {
			const got = readHeldReframe({
				run: reusable,
				frozen
			});
			if (got.proposal.kind === "terms") {
				say(deps, `reframe: using the result already collected (run ${reusable.run_id})`);
				return got;
			}
		}
	}
	let hc;
	try {
		hc = await deps.connectHc(hcConfig(project));
	} catch (error) {
		throw notReady("hc_unreachable", `Could not reach hc (${error instanceof Error ? error.message : String(error)}), so no terms were proposed. Nothing was started.`);
	}
	try {
		let run = await reconcileInFlight(deps, project, hc, earlier.findLast((r) => IN_FLIGHT.includes(r.state)) ?? null);
		if (run && run.inputs_sha256 !== digest) {
			await endStaleRun(deps, project, hc, run, talk);
			run = null;
		}
		if (run) say(deps, `reframe: picking up run ${run.run_id} (terminal ${run.terminal.address})`);
		else {
			const now = deps.now().toISOString();
			const attempt = earlier.length + 1;
			const runId = `${now.slice(0, 10).replaceAll("-", "")}-${FEEL_SCOPE}-reframe-${deps.randomHex(8)}`;
			const nonce = deps.randomHex(32);
			const candidateDir = candidateRel(words.round, attempt);
			const { packet, package_sha256 } = buildReframePacket({
				runId,
				round: words.round,
				attempt,
				nonce,
				story: story.id,
				expectedRevision: story.revision,
				route: reframer.route,
				skills: reframer.skills,
				topic,
				genre,
				reframe: {
					from: words.from.kind,
					source: words.from,
					input: "words",
					parts: words.parts,
					bank: "terms"
				},
				inputs,
				candidateDir
			});
			const identity = {
				run_id: runId,
				round: words.round,
				attempt
			};
			const adapter = adapterFor(reframer.route.kind);
			const warnings = [];
			const { runDir, discoverable, candidateBind } = prepareRunDir(deps, project, adapter, {
				runId,
				candidateDir,
				packet,
				prompt: renderPrompt(packet, REFRAME_SHAPE),
				texts,
				copies: [],
				skills: reframer.skills,
				lock: reframer.lock,
				sources: reframer.sources
			}, warnings);
			const prepared = {
				schema: "bungo-reframe-run/v1",
				run_id: runId,
				story: story.id,
				stage: FEEL_SCOPE,
				role: REFRAME_ROLE,
				from: words.from,
				words_sha256: words.sha256,
				parts: words.parts,
				round: words.round,
				attempt,
				nonce,
				package_sha256,
				inputs_sha256: digest,
				state: "prepared",
				created_at: now,
				updated_at: now,
				run_dir: runDir,
				candidate_dir: candidateDir,
				route: packet.route,
				argv: adapter.buildArgv({
					model: reframer.route.model,
					effort: reframer.route.effort,
					permissionMode: resolvePermissionMode(reframer.route.permission_mode),
					permissions: {
						sandbox: "agent-default",
						network: false
					},
					firstMessage: firstMessageFor(identity),
					cwd: runDirOf(project, runId)
				}),
				terminal: {
					name: terminalName(`${FEEL_SCOPE}-reframe`, runId, words.round, attempt),
					labels: {
						...hcConfig(project).labels,
						bungo_run: runId,
						bungo_attempt: attemptId(identity),
						bungo_story: story.id,
						bungo_stage: FEEL_SCOPE,
						bungo_role: REFRAME_ROLE
					}
				},
				skills: reframer.skills,
				inputs: packet.inputs,
				review_targets: [],
				discoverable,
				candidate_bind: candidateBind,
				warnings,
				history: [{
					at: now,
					state: "prepared",
					note: "intent saved before contacting hc"
				}]
			};
			writeJson(stateFile(project, runId), prepared);
			run = await launchChecked(deps, project, hc, prepared, talk);
		}
		return readHeldReframe(await awaitHeld(deps, project, hc, run, talk, reframeCollectSpec(run)));
	} catch (error) {
		if (error instanceof HcTransportError || error instanceof HcRpcError) throw notReady("hc_lost", `The connection to hc was lost while the reframer was at work (${error.message}). Run \`${talk.again}\` again and it picks up where it stopped; ${talk.kept}.`);
		throw error;
	} finally {
		await hc.close().catch(() => void 0);
	}
}
/**
* The latest proposal of the reframer for these words that nobody decided:
* the one a relayed decision is matched against. Its frozen copy must still
* be the one the host verified.
*/
function heldReframe(project, story, words) {
	const key = sourceKey(words.from);
	const run = listReframeRuns(project, story.id).findLast((r) => sourceKey(r.from) === key && r.words_sha256 === words.sha256 && r.state === "held" && r.tree_sha256 !== void 0 && r.reframe_record === void 0);
	if (!run) return null;
	const frozen = frozenDir(project, run.run_id);
	if (candidateDigest(scanDir(frozen)) !== run.tree_sha256) throw conflict("evidence_changed", `The host's frozen copy of what run "${run.run_id}" proposed no longer matches its recorded digest. It will not be used. Nothing was recorded.`);
	return readHeldReframe({
		run,
		frozen
	});
}
/** What goes with a term wherever it is listed for the person. `new` is said every time. */
function termContext(term) {
	const category = termCategory(term.category);
	const where = category ? `${category.zh} (${category.en})` : term.category;
	return [
		term.origin === "bank" ? `from bungo's term bank (${term.bank_id ?? ""}), ${where}` : `NEW: not in bungo's term bank; an agent proposed it (${where})`,
		`your words: "${brief(term.quote, 240)}"`,
		`what it would mean here: ${term.meaning}`,
		..."sign" in term && term.sign !== void 0 ? [`how to tell it apart: ${term.sign}`] : [],
		...category?.picture === true ? ["about a picture: the copy applies it to what copy controls; the rest is a note for whoever makes the picture"] : []
	];
}
/** Lines put in before the first `Next:` line, or at the end when there is none. */
function beforeNext(lines, extra) {
	const at = lines.findIndex((line) => line.startsWith("Next:"));
	return at === -1 ? [...lines, ...extra] : [
		...lines.slice(0, at),
		...extra,
		...lines.slice(at)
	];
}
/** The proposed terms as the agent reads them back to its person: numbered, each with its full text. */
function reframeReadBack(terms) {
	return terms.map((term, i) => listItem(String(i + 1), proposedText(term), termContext(term), "  "));
}
/** The proposed terms for --json: each with the text a relayed pick names it by. */
function reframeItems(terms) {
	return terms.map((term, i) => ({
		number: String(i + 1),
		text: proposedText(term),
		origin: term.origin,
		...term.bank_id !== void 0 ? { bank_id: term.bank_id } : {},
		category: term.category,
		quote: term.quote,
		meaning: term.meaning,
		...term.sign !== void 0 ? { sign: term.sign } : {}
	}));
}
function keptTerm(term, id) {
	return {
		id,
		term_zh: term.term_zh,
		term_en: term.term_en,
		category: term.category,
		meaning: term.meaning,
		quote: term.quote,
		span: term.span,
		origin: term.origin,
		...term.bank_id !== void 0 ? { bank_id: term.bank_id } : {},
		worded: "proposed"
	};
}
/**
* A bank term the person names themselves: "<the term as `bungo reframe
* terms` lists it>=<the words of theirs it names>". Only a bank term can be
* added; the span has to be in their words.
*/
function addedTerm(supplied, words) {
	const match = matchEditText(TERM_BANK.map((t) => termText(t)), supplied);
	if (match.kind === "no_words" && supplied.includes("=")) throw configError("add_empty_words", `--add "${brief(supplied, 120)}" names no words of the person's after "=". A term names a span of their words: --add "<a bank term>=<the words of theirs it names>". Nothing was recorded.`);
	if (match.kind !== "match") throw configError("add_not_in_bank", `--add takes "<a bank term, as bungo reframe terms lists it>=<the words of theirs it names>"; "${brief(supplied, 120)}" does not start with a term of the bank followed by "=". A term outside the bank comes only from the reframer's proposal. Nothing was recorded.`);
	const term = TERM_BANK[match.index];
	const span = findInParts(words.parts, match.words);
	if (!span) throw configError("span_not_found", `--add names ${termText(term)} for "${brief(match.words, 120)}", which is not in ${words.label}, character for character. A term names a span of the person's words. Nothing was recorded.`);
	return {
		term,
		span,
		quote: (words.parts.find((p) => p.part === span.part)?.text ?? "").slice(span.start, span.end)
	};
}
/**
* A meaning in the person's own words, as a packet carries it: one line,
* refused when longer than a proposed meaning may be.
*/
function ownMeaning(said) {
	const line = said.replace(/\s+/g, " ").trim();
	if (line.length > 200) throw configError("meaning_too_long", `A term's meaning is one plain line of at most 200 characters; the words given are ${line.length}. Nothing was recorded.`);
	return line;
}
const REFRAME_TERM_FLAGS = "--keep-text \"<the term as shown>\", --edit-text \"<the term as shown>=<their words for what it means>\", --add \"<a bank term>=<the words of theirs it names>\" or --no-terms";
/**
* What the person decided about the proposed terms, as it was relayed: which
* they keep and which they reworded, each named by its text as it was shown
* (D-14), and any bank term they named themselves. Nothing is kept by
* default: a term that is not named is dropped.
*/
function relayedTerms(terms, words, options, template, reply) {
	const items = reframeItems(terms);
	const chosen = relayedSelection({
		action: "Recording which terms the person keeps",
		template,
		noun: "term",
		of: "the latest proposal for these words",
		texts: terms.map((t) => proposedText(t)),
		numbers: items.map((item) => String(item["number"])),
		listing: reframeReadBack(terms),
		items
	}, {
		keepText: options.keepText ?? [],
		editText: options.editText ?? []
	}, "<the term as shown>=<their words for what it means>");
	const kept = [];
	const picked = [];
	for (const [at, said] of [...chosen.entries()].sort((x, y) => x[0] - y[0])) {
		const term = terms[at];
		const id = `k${kept.length + 1}`;
		kept.push(said === null ? keptTerm(term, id) : {
			...keptTerm(term, id),
			meaning: ownMeaning(said),
			worded: "edited",
			proposed_meaning: term.meaning
		});
		picked.push({
			...contentPick(proposedText(term)),
			term: id
		});
	}
	return {
		terms: relayedAdds(kept, words, options.add ?? [], reply),
		picked
	};
}
/**
* The bank terms the person named themselves in a relay, after the terms
* they kept: each one their reply names, with a span of their words, at
* most as many as a proposal holds.
*/
function relayedAdds(kept, words, adds, reply) {
	if (adds.length > REFRAME_TERMS.max) throw configError("too_many_adds", `--add is given ${adds.length} times; a person adds at most ${REFRAME_TERMS.max} bank terms at once, as at a terminal. Nothing was recorded.`);
	for (const item of adds) {
		const added = addedTerm(item, words);
		if (!wordsName(reply, added.term)) throw configError("add_not_in_words", `--add names ${termText(added.term)}, and the person's reply does not name it. A term is added only when the person names it in their own words: relay their reply as they said it. Nothing was recorded.`);
		if (kept.some((t) => t.bank_id === added.term.id)) throw configError("term_twice", `${termText(added.term)} is named twice. Keep a proposed term with --keep-text, or add a bank term with --add, once. Nothing was recorded.`);
		kept.push({
			id: `k${kept.length + 1}`,
			term_zh: added.term.zh,
			term_en: added.term.en,
			category: added.term.category,
			meaning: added.term.meaning,
			quote: added.quote,
			span: added.span,
			origin: "bank",
			bank_id: added.term.id,
			worded: "added"
		});
	}
	return kept;
}
const ADD_TERM_QUESTION = "Add a term of the bank yourself? Type it as `bungo reframe terms` lists it, then = and the words of yours it names, like `懸念 (suspense)=<your words>`. Press Enter to finish.";
/**
* The person goes through the proposed terms at a terminal: keeps a term,
* puts its meaning in their own words, or drops it; then may name bank terms
* themselves. Only what comes out of here is theirs.
*/
async function goThroughTerms(deps, terms, words) {
	const human = deps.human;
	const kept = [];
	for (const [i, term] of terms.entries()) {
		const choice = await keepEditDelete(human, [
			"",
			`${i + 1} of ${terms.length} · ${proposedText(term)}`,
			...termContext(term).map((line) => `  ${line}`)
		]);
		if (choice === "delete") continue;
		const id = `k${kept.length + 1}`;
		if (choice === "keep") {
			kept.push(keptTerm(term, id));
			continue;
		}
		let meaning = null;
		let refused = false;
		for (let tries = 0; tries < 3 && meaning === null; tries++) {
			const said = await human.ask("Say in a line what it means to you here. Press Enter to keep the meaning as it is.");
			if (said.trim() === "") break;
			try {
				meaning = ownMeaning(said);
			} catch (error) {
				if (!(error instanceof BungoError)) throw error;
				refused = true;
				human.say(`  A meaning is one line of at most 200 characters; that was ${said.replace(/\s+/g, " ").trim().length}. Say it shorter.`);
			}
		}
		if (meaning === null && refused) human.say("  The meaning stays as it was proposed.");
		kept.push(meaning === null || meaning === term.meaning ? keptTerm(term, id) : {
			...keptTerm(term, id),
			meaning,
			worded: "edited",
			proposed_meaning: term.meaning
		});
	}
	human.say("");
	for (let asked = 0; asked < REFRAME_TERMS.max; asked++) {
		const answer = await human.ask(ADD_TERM_QUESTION);
		if (answer.trim() === "") break;
		try {
			const added = addedTerm(answer, words);
			if (kept.some((t) => t.bank_id === added.term.id)) {
				human.say(`  ${termText(added.term)} is already kept.`);
				continue;
			}
			kept.push({
				id: `k${kept.length + 1}`,
				term_zh: added.term.zh,
				term_en: added.term.en,
				category: added.term.category,
				meaning: added.term.meaning,
				quote: added.quote,
				span: added.span,
				origin: "bank",
				bank_id: added.term.id,
				worded: "added"
			});
		} catch (error) {
			if (!(error instanceof BungoError)) throw error;
			human.say(`  ${error.message.replace(/ Nothing was recorded\.$/, "")}`);
		}
	}
	return kept;
}
/** One confirmed term on one line, with the words it names; `new` is always said. */
function termSummary(term) {
	return `${proposedText(term)}${term.origin === "new" ? " [NEW: not in bungo's term bank]" : ""} for "${brief(term.quote, 80)}": ${brief(term.meaning, 160)}`;
}
/**
* Write what the person decided: a reframe record next to their words, and
* the reframer's run as evidence. The words themselves are not touched.
*/
function fileReframe(deps, project, storyId, words, held, decided) {
	const at = deps.now().toISOString();
	const record = {
		type: "reframe",
		id: `reframe-${deps.randomHex(8)}`,
		from: words.from,
		words_sha256: words.sha256,
		terms: decided.terms,
		proposal: held ? {
			run_id: held.run.run_id,
			attempt_id: attemptId(held.run),
			tree_sha256: held.run.tree_sha256,
			evidence: fileEvidence(project, held.run, held.frozen)
		} : null,
		...decided.picked !== void 0 && decided.picked.length > 0 ? { picked: decided.picked } : {},
		words: decided.words,
		source: decided.source,
		recorded_at: at
	};
	const story = appendRecords(project, storyId, loadStory(project, storyId).revision, [record]);
	if (held) saveRun(project, {
		...held.run,
		reframe_record: record.id
	}, "adopted", `decided by the person: ${record.id} at revision ${story.revision}`, at);
	return {
		record,
		story
	};
}
function reframeRecordedLines(record, words) {
	return recorded([
		record.terms.length > 0 ? `${record.terms.length} term${record.terms.length === 1 ? "" : "s"} the person confirmed for ${words.label}, ${sourceText(record.source)} (${record.id})` : `the person kept none of the proposed terms for ${words.label}, ${sourceText(record.source)} (${record.id}); earlier terms for the same words no longer count`,
		...record.terms.map((term) => `  ${termSummary(term)}`),
		"the person's words themselves are unchanged; the terms are filed next to them"
	], []);
}
function nothingLine(proposal, words) {
	return `The reframer found nothing to reframe in ${words.label}: ${NOTHING_TEXT[proposal.reason]} (${proposal.reason})${proposal.note !== "" ? `. ${proposal.note}` : ""}. No terms are shown and nothing is recorded.`;
}
function proposalData(held) {
	const proposal = held.proposal;
	return proposal.kind === "none" ? {
		run: held.run.run_id,
		kind: "none",
		reason: proposal.reason,
		note: proposal.note
	} : {
		run: held.run.run_id,
		kind: "terms",
		terms: proposal.terms,
		items: reframeItems(proposal.terms)
	};
}
/** The proposal as the agent is told to read it back, and how to relay what the person decides. */
function reframeProposalLines(terms, words, template, lead = "Next:") {
	const fresh = terms.filter((t) => t.origin === "new").length;
	return [
		`An agent read ${words.label} and proposes ${terms.length} term${terms.length === 1 ? "" : "s"} that could name how the person wants the piece to feel${fresh > 0 ? `; ${fresh} of them NEW, not in bungo's term bank` : ""}. Nothing is kept until the person keeps it. Read these back to them, each with their own words next to it. ${BY_TEXT}`,
		...reframeReadBack(terms),
		`${lead} relay what they decide about the terms, with the words in which they said so: ${template}`,
		"  A term you do not name is dropped; nothing is kept by default. --edit-text puts the meaning in their words; the term and their words stay as they are."
	];
}
/** Go through a proposal at a terminal and file what the person keeps. */
async function confirmTermsAtTerminal(deps, project, storyId, words, held) {
	const terms = held.proposal.terms;
	heading(deps.human, `How you want it to feel, in named terms. Story ${storyId}`, [`Your words: ${words.label}. They stay as you said them; a term only names a part of them.`, `An agent proposes ${terms.length} term${terms.length === 1 ? "" : "s"}. Nothing counts until you keep it.`]);
	const kept = await goThroughTerms(deps, terms, words);
	return fileReframe(deps, project, storyId, words, held, {
		terms: kept,
		words: await confirm(deps.human, kept.length > 0 ? kept.map(termSummary) : ["no term; your words stand as they are, and earlier terms for them no longer count"], "reframe_declined"),
		source: HUMAN_SOURCE
	});
}
/**
* After `feel` recorded a reaction: have the reframer read the same words.
* It never holds the words up and never changes them: whatever happens here
* is said after they are on record. At a terminal the person goes through
* the terms; relayed, the terms are printed for the agent to read back, and
* what the person decides is relayed with `bungo reframe`.
*/
async function reframeAfterFeel(deps, project, story, layers, reaction, relay) {
	const storyId = story.id;
	const reframer = reframerOrWhy(project, layers);
	if ("missing" in reframer) return reframer.placeholder ? {
		lines: [`Hint: ${reframer.missing}`],
		data: { reframe: null },
		story
	} : {
		lines: [],
		data: {},
		story
	};
	const words = feelWords(reaction);
	const again = `bungo reframe --story ${storyId} --from feel`;
	deps.progress("Reading the words for terms that could name how the piece should feel. An agent proposes; the person decides.");
	let held;
	try {
		held = await runReframe(deps, project, story, layers, words, reframer, again);
	} catch (error) {
		if (!(error instanceof BungoError)) throw error;
		return {
			lines: [`No terms were proposed: ${error.message}`, `  To have the words read for terms again: ${again}`],
			data: {
				reframe: null,
				reframe_problem: error.code
			},
			story
		};
	}
	if (held.proposal.kind === "none") return {
		lines: [nothingLine(held.proposal, words)],
		data: { reframe: { proposal: proposalData(held) } },
		story
	};
	if (relay) {
		const template = `${again} --relayed-from "${relay.from}" --verbatim "<the words in which they answered>"   with ${REFRAME_TERM_FLAGS}`;
		return {
			lines: reframeProposalLines(held.proposal.terms, words, template, "Also:"),
			data: { reframe: { proposal: proposalData(held) } },
			story
		};
	}
	try {
		const filed = await confirmTermsAtTerminal(deps, project, storyId, words, held);
		return {
			lines: reframeRecordedLines(filed.record, words),
			data: { reframe: filed.record },
			story: filed.story
		};
	} catch (error) {
		if (!(error instanceof BungoError)) throw error;
		return {
			lines: [`No terms were recorded: ${error.message} Your words are on record as they are.`, `  To go through the terms again: ${again}`],
			data: {
				reframe: null,
				reframe_problem: error.code
			},
			story
		};
	}
}
/** `bungo reframe terms`: the bank, as the reframer is given it. Needs no project. */
function reframeTermsResult() {
	const lines = [
		"bungo's term bank: names from literary craft, rhetoric and visual design for how a piece should feel.",
		"A reframer proposes from it and the person confirms; the hints are for the reframer only, and bungo matches nothing against them.",
		""
	];
	for (const category of TERM_CATEGORIES) {
		lines.push(`${category.zh} (${category.en}) — ${category.id}${category.picture ? "   about a picture: applied to what copy controls; the rest is a note for whoever makes the picture" : ""}`);
		for (const term of TERM_BANK.filter((t) => t.category === category.id)) lines.push(`  ${termText(term)}   [${term.id}]`, `      ${term.meaning}  ${term.meaning_en}`);
		lines.push("");
	}
	lines.push("To add a bank term the person names themselves, in a relay: --add \"<the term as listed here>=<the words of theirs it names>\".");
	return {
		exit: 0,
		data: {
			categories: TERM_CATEGORIES,
			terms: TERM_BANK
		},
		text: lines
	};
}
/**
* `bungo reframe`: named terms for how a person wants the piece to feel,
* read from their own words on record: the latest reaction (`--from feel`),
* the goal (`--from goal`) or a direction note (`--from direction`).
*
*   propose   without a relay, the reframer reads the words and proposes 2
*             to 4 terms, or says there is nothing to reframe. At a terminal
*             the person goes through them; otherwise they are printed for
*             the agent to read back, and nothing is recorded.
*   decide    `--relayed-from`, `--verbatim` and `--keep-text`, `--edit-text`,
*             `--add` or `--no-terms`: what the person decided, each term
*             named by its text as shown. A term not named is dropped.
*
* It never writes the person's words, the goal's effects or a technique pick.
*/
async function cmdReframe(deps, projectDir, action, options = {}) {
	if (action === "terms") return reframeTermsResult();
	if (action !== void 0) throw configError("unknown_action", `bungo reframe takes one action, "terms", or none. Got "${action}". See bungo reframe --help.`);
	if (options.story === void 0) throw configError("missing_option", "--story is required. See bungo reframe --help.");
	const storyId = options.story;
	if (options.from !== void 0 && !isReframeFrom(options.from)) throw configError("invalid_from", `--from takes ${REFRAME_FROM.join(", ")}; got "${options.from}". Nothing was read.`);
	const keep = options.keepText ?? [];
	const edits = options.editText ?? [];
	const adds = options.add ?? [];
	const deciding = keep.length > 0 || edits.length > 0 || adds.length > 0 || options.noTerms === true;
	if (options.noTerms === true && (keep.length > 0 || edits.length > 0 || adds.length > 0)) throw configError("invalid_selection", "--no-terms keeps none, so it cannot be given with --keep-text, --edit-text or --add. Nothing was recorded.");
	const project = openProject(projectDir ?? deps.cwd);
	let story = loadStory(project, storyId);
	const layers = loadLayers(project, story);
	const from = options.from ?? (draftState(story, reviewLoopCap(layers)?.max_rounds ?? null).reaction ? "feel" : "goal");
	const words = reframeWordsOf(project, story, layers, from, options.material);
	const again = `bungo reframe --story ${storyId} ${reframeFromFlags(words)}`;
	const template = `${again} ${RELAY_HINT}   with ${REFRAME_TERM_FLAGS}`;
	const action_ = "Recording which terms the person keeps";
	const relay = relayed(deps, options, action_, template);
	if (!relay && deciding) requireRelay(deps.env, action_, void 0, template);
	const base = {
		story: storyId,
		from: words.from,
		words_sha256: words.sha256
	};
	if (relay) {
		const held = heldReframe(project, story, words);
		const addOnly = adds.length > 0 && keep.length === 0 && edits.length === 0 && options.noTerms !== true;
		if ((!held || held.proposal.kind === "none") && addOnly) {
			const source = relayedSource(relay.from, relay.words);
			const earlier = latestReframe(story.records, sourceKey(words.from));
			const filed = fileReframe(deps, project, storyId, words, null, {
				terms: relayedAdds(earlier && earlier.words_sha256 === words.sha256 ? earlier.terms.map((term, i) => ({
					...term,
					id: `k${i + 1}`
				})) : [], words, adds, relay.words),
				words: relay.words,
				source
			});
			story = filed.story;
			return {
				exit: 0,
				data: {
					...base,
					relayed: true,
					revision: story.revision,
					reframe: filed.record
				},
				text: [...reframeRecordedLines(filed.record, words), `Next: bungo draft --story ${storyId}`]
			};
		}
		if (!held) throw notReady("no_proposal", `No proposal of the reframer for ${words.label} waits for the person's decision. Have one made and read it to them first: ${again}. A bank term the person names themselves can be added without one: --add "<a bank term>=<the words of theirs it names>". Nothing was recorded.`);
		if (held.proposal.kind === "none") throw configError("nothing_to_confirm", `The reframer found nothing to reframe in ${words.label} (${held.proposal.reason}); there is no term to keep. A bank term the person names themselves can still be added with --add alone. Nothing was recorded.`);
		if (!deciding) throw decisionRequired(action_, template, reframeReadBack(held.proposal.terms));
		const source = relayedSource(relay.from, relay.words);
		const went = relayedTerms(held.proposal.terms, words, options, template, relay.words);
		const filed = fileReframe(deps, project, storyId, words, held, {
			terms: went.terms,
			picked: went.picked,
			words: relay.words,
			source
		});
		story = filed.story;
		return {
			exit: 0,
			data: {
				...base,
				relayed: true,
				revision: story.revision,
				reframe: filed.record
			},
			text: [...reframeRecordedLines(filed.record, words), `Next: ${filed.record.terms.length > 0 ? `the writer and the reviewer of the next round are given each term with the person's words: bungo draft --story ${storyId}` : `bungo draft --story ${storyId}`}`]
		};
	}
	requireHost(deps.env, "Proposing terms for the person's words");
	const reframer = reframerSetup(project, layers);
	if ("missing" in reframer) throw configError("no_route", reframer.missing, {
		looked_up: [...REFRAME_ROUTE_KEYS],
		file: `${RULES_DIR}/layers/`
	});
	deps.progress(`Reading ${words.label} for terms that could name how the piece should feel (route ${reframer.route_key}). An agent proposes; the person decides.`);
	const held = await runReframe(deps, project, story, layers, words, reframer, again);
	const data = {
		...base,
		route_key: reframer.route_key,
		proposal: proposalData(held)
	};
	if (held.proposal.kind === "none") return {
		exit: 0,
		data,
		text: [nothingLine(held.proposal, words)]
	};
	if (!deps.human.interactive) return {
		exit: 0,
		data,
		text: reframeProposalLines(held.proposal.terms, words, template)
	};
	const filed = await confirmTermsAtTerminal(deps, project, storyId, words, held);
	story = filed.story;
	return {
		exit: 0,
		data: {
			...data,
			revision: story.revision,
			reframe: filed.record
		},
		text: [...reframeRecordedLines(filed.record, words), `Next: bungo draft --story ${storyId}`]
	};
}
/**
* The terms in force for a round: what the person confirmed for the reaction
* the round answers, for the goal it is written for and for the direction
* notes it is given, each while those words are unchanged.
*/
function reframeInForce(story, loop, goal, material) {
	const records = reframesInForce(story.records, {
		reaction: loop.reaction?.id ?? null,
		goal: {
			id: goal.id,
			sha256: wordsSha256({
				kind: "goal",
				goal: goal.id,
				from: goal.from
			}, GOAL_QUESTIONS.map((q) => ({
				part: q,
				text: goal.answers[q]
			})))
		},
		directions: material.filter((m) => m.kind === DIRECTION_KIND).map((m) => ({
			name: m.name,
			sha256: m.sha256
		}))
	});
	const terms = reframeBrief(records);
	if (terms.length === 0) return null;
	return {
		records: records.filter((r) => r.terms.length > 0).map((r) => r.id),
		packet: {
			input: "reframe",
			terms
		}
	};
}
/** What the reviewer says about each confirmed term, variant by variant. */
function reframeAnswerLines(content) {
	if (content.reframe.length === 0) return [];
	const said = reviewReframeOf(content.review);
	const lines = ["── How you want it to feel, term by term: did each variant answer it? ──"];
	for (const term of content.reframe) {
		lines.push(`${proposedText(term)}${term.origin === "new" ? " [NEW: not in bungo's term bank]" : ""} for "${brief(term.quote, 60)}": ${brief(term.meaning, 120)}`);
		for (const variant of said.find((item) => item.term === term.id)?.variants ?? []) lines.push(`  ${variant.id} ${variant.answered}: ${variant.note}`);
	}
	return lines;
}
/**
* `bungo accept`: the person takes one variant of the latest round as the
* piece. It is their decision, recorded from a terminal, at any round: when
* they are happy with it, or when the round cap is reached. It publishes
* nothing.
*/
async function cmdAccept(deps, projectDir, storyId, options) {
	const project = openProject(projectDir ?? deps.cwd);
	const relay = relayed(deps, options, "Accepting a draft", `bungo accept --story ${storyId} --variant <id> ${RELAY_HINT}`);
	if (!relay) requirePerson(deps.human, deps.env, "Accepting a draft", `bungo accept --story ${storyId} --variant <id> ${RELAY_HINT}`);
	const story = loadStory(project, storyId);
	const cap = reviewLoopCap(loadLayers(project, story))?.max_rounds ?? null;
	const latest = draftState(story, cap).latest;
	if (!latest) throw notReady("no_draft", `Nothing has been drafted for story "${storyId}" yet. Write a round first: bungo draft --story ${storyId}`);
	const content = readRound(project, latest, story);
	const ids = content.variants.map((v) => v.id);
	let chosen = options.variant !== void 0 ? parseVariant(options.variant, ids) : null;
	if (options.variant !== void 0 && chosen === null) throw configError("unknown_variant", `Round ${latest.round} has no variant "${options.variant}". Variants: ${ids.join(", ")}.`);
	const notes = replayNotes(story, latest, storyId);
	let verbatim;
	let source = HUMAN_SOURCE;
	if (relay) {
		if (chosen === null) throw configError("variant_required", `Say which variant the person accepted: --variant <id>. Round ${latest.round} has ${ids.join(", ")}. Nothing was recorded.`);
		verbatim = relay.words;
		source = relayedSource(relay.from, relay.words);
	} else {
		heading(deps.human, `Accept a draft. Story ${storyId}, round ${latest.round}${cap !== null ? ` of ${cap}` : ""}`, ["Accepting is your decision and it is recorded as yours. It publishes nothing."]);
		for (const line of notes) deps.human.say(`Note: ${line}`);
		if (chosen === null) {
			for (const [i, variant] of content.variants.entries()) deps.human.say(`  ${i + 1}. ${variant.id}: ${variant.approach}`);
			const answer = await deps.human.ask("Which variant do you accept? Type its id or its number.");
			chosen = parseVariant(answer, ids);
			if (chosen === null) throw notReady("variant_unclear", `"${answer}" is not one of the variants (${ids.join(", ")}). Nothing was recorded.`);
		}
		const shown = content.variants.find((v) => v.id === chosen);
		deps.human.say(`── Variant ${shown.id}: ${shown.approach} ──`);
		deps.human.say(shown.text.trimEnd());
		deps.human.say("");
		verbatim = await deps.human.ask("Anything you want to say about it? Your words are kept as typed. Press Enter to skip.");
		await confirm(deps.human, [`you accept variant ${shown.id} of round ${latest.round} as the copy of story ${storyId}`, ...verbatim.trim() !== "" ? [`your words: "${brief(verbatim, 200)}"`] : []], "acceptance_declined");
	}
	const variant = content.variants.find((v) => v.id === chosen);
	const at = deps.now().toISOString();
	const output = `${ROADMAP_DIR}/stories/${storyId}/accepted/copy.md`;
	const record = {
		type: "acceptance",
		id: `acceptance-r${latest.round}-${deps.randomHex(8)}`,
		stage: "copy",
		draft: latest.id,
		round: latest.round,
		variant: variant.id,
		verbatim,
		bound_sha256: latest.runs.find((r) => r.step === "write")?.tree_sha256 ?? "",
		output,
		source,
		recorded_at: at
	};
	const next = appendRecords(project, storyId, story.revision, [record]);
	writeFileAtomic(path.join(project.root, ...output.split("/")), `${variant.text.trimEnd()}\n`);
	return {
		exit: 0,
		data: {
			story: storyId,
			acceptance: record,
			revision: next.revision,
			output
		},
		text: [...relay ? notes.map((line) => `Note for the person: ${line}`) : [], ...recorded([relay ? `the person accepted variant ${variant.id} of round ${latest.round} of story ${storyId} (${record.id}, revision ${next.revision}), ${sourceText(source)}: "${brief(verbatim, 200)}"` : `you accepted variant ${variant.id} of round ${latest.round} of story ${storyId} (${record.id}, revision ${next.revision})`, `the accepted text is in ${output}`], ["publishing is yours to do; bungo publishes nothing.", `to reopen the piece, say what should change: bungo feel --story ${storyId}`])]
	};
}
// src/skill/SKILL.md
var SKILL_default = "---\nname: bungo\ndescription: Write copy with bungo. You are the agent your person talks to. You run one command that drafts a round with other agents (brief, fetch, write, review), read the round back to your person, and record what they say in their own words. Use when your person asks for a title, a description, a script or a post in a project that has a story-rules/ folder.\n---\n\n# bungo\n\nbungo is a CLI that writes copy with agents. You drive it. Your person talks\nto you and to nobody else: there is no editor in between and no other agent\nto hand the work to. bungo starts the agents that write and check, through\nhc, and keeps the record. You run the commands, read the results to your\nperson, and pass on what they say, word for word.\n\n## Start here\n\n1. Read the project's own `AGENTS.md` and `README.md` first. They say what\n   the project is and what your person expects.\n2. When you come back to a project, ask where things stand before you do\n   anything: `bungo next --story <id>` and `bungo status`. Neither starts\n   or changes anything.\n3. Do the one command `next` names. Then read what it printed.\n\n`bungo --help` is the command map. `bungo <command> --help` gives the exact\narguments of one command.\n\n## The loop\n\n```text\ngoal → draft → (read it to your person) → feel → draft → … → accept\n```\n\n| `next` says       | Run                                 | Then                                                       |\n| ----------------- | ----------------------------------- | ---------------------------------------------------------- |\n| no goal on record | `bungo goal`, with their words      | see the procedure `setup`                                  |\n| `draft`           | `bungo draft --story <id>`          | read the round to your person: procedure `draft`           |\n| `feel`            | ask your person how it reads        | relay their words with `bungo feel`: procedure `feel`      |\n| `cap`             | tell your person the cap is reached | they accept one, or they change the cap                    |\n| `accepted`        | nothing                             | publishing is your person's to do; bungo publishes nothing |\n\nWhen your person wants the piece to have an effect, such as getting the\nclick, they name it with their goal (`bungo goal --effect <name>`). bungo\nthen suggests technique principles for it. Nothing is used until your person\npicks: see the procedure `technique`.\n\nWhen your person says how it should feel only in open words (\"make it grab\npeople\"), bungo can propose named terms for those words, from literary\ncraft, rhetoric or visual design. Nothing counts until your person keeps a\nterm, and their words are never changed: see the procedure `reframe`.\n\n`bungo draft` runs a whole round without anybody watching: a brief (who\nreads the piece, and what the material explains or only names), a fetch of\nthe original sources for what is only named when the project has the fill\nstep on, two or three variants by a writer, and notes by a reviewer that did\nnot write them. It takes minutes. It is safe to run again: finished steps are\nkept.\n\nWhen your person wants the accepted copy written again as a complete\nscript in another style — a screenplay, a storyboard script, a narration\nscript — run `bungo rewrite --story <id> --style <word>`. The style is a\nword they name, never a fixed list. With `--align-to <person>` the rewrite\naligns to that person's writing voice, and the alignment step checks it\nreads in that voice first, then the goal, the facts, and the visuals\nsecond. When they say how a rewrite reads, record it with `bungo feel\n--story <id> --rewrite <rewrite id>`, and rewrite it again from that\nscript with `bungo rewrite --story <id> --style <word> --from-rewrite\n<rewrite id>`; without their reaction to it, that refuses. See the\nprocedure `rewrite`.\n\n## Your person's words\n\nA goal, how a round reads, and an acceptance are your person's to say. You\npass them on; you never write them.\n\n- Pass on exactly what they said. Not a summary, not a tidied or translated\n  version, not what you think they meant, and never something they did not\n  say. If you are not sure what they meant, ask them; do not fill it in.\n- Always say where they said it: `--relayed-from \"<where>\"`, for example\n  `--relayed-from chat`.\n- Their words go in `--verbatim \"<their exact words>\"`, or in a file with\n  `--verbatim-file <path>` when they are long or have quotes in them.\n- The record says that the words were relayed, where from, and keeps a\n  digest of them. They count as your person's own.\n\n```text\nbungo goal   --story <id> --relayed-from chat --audience \"<their words>\" --desired-action \"<their words>\" --takeaway \"<their words>\"\nbungo feel   --story <id> --relayed-from chat --verbatim \"<their words>\" [--direction \"<a number above, or their words>\"]\nbungo accept --story <id> --variant <id> --relayed-from chat --verbatim \"<their words>\"\n```\n\n## When to stop and ask your person\n\n- A round was printed. Show it and ask how it reads. Do not answer for them\n  and do not start another round: `bungo draft` refuses until they have\n  reacted.\n- `next` says `cap`, or `draft` says the round cap is reached.\n- A command says a route is missing or still a placeholder, a cap is not\n  set, or the lock drifted. Those are project settings and they are your\n  person's: say what the message says, and change a setting only when they\n  tell you to.\n- A gap that is a decision about the piece (\"editorial\"), or one nobody\n  could fill. Tell them; do not fill it yourself.\n- Anything in `bungo setup` that is the person's part, and `approve` on the\n  staged path. Every one of them takes their words relayed like `feel`; no\n  step needs a terminal. Where several things are decided at once (`setup\n  choose`, `log`, `standard`, `principles`), run the command without a relay\n  first: it prints what to show them, numbered and in full, and the\n  relayed form. Then relay what they picked, each item named by its text\n  as shown, and their reply. See the procedure `setup`.\n\n## What you never do\n\n- Write copy yourself in place of a round, or edit a variant.\n- Edit `story-ledger/`, `story-rules/skills-lock.json` or anything under\n  `story-roadmap/`. bungo is the only writer of the record.\n- Pick a model. Routes are named in the project's rules layers.\n- Fill a gap from what you know, or relay it to another agent. The fill step\n  does that, from the sources, when the project has it on.\n- Accept for your person, or choose the variant for them.\n\n## Reading results\n\nEvery command prints plain lines. Add `--json` when you need what the lines\nleave out: ids, digests, every claim of the material check, the full text of\neach variant. Progress goes to stderr and the result to stdout. See the\nreference `json`.\n\nExit codes: 0 ok · 1 a check failed · 2 bad arguments or settings · 3\nwaiting on a person, a run or evidence · 4 conflict. Exit 3 is not a\nfailure: read the message, it names what is waited for.\n\n## Procedures\n\nRead one with `bungo --skill <name>`.\n\n- `setup`: start a project or a story: layout, routes, caps, the goal.\n- `material`: what a piece is written from, how to attach it, how to mark an earlier draft, and how to take it out.\n- `technique`: suggest technique principles for an effect, and record your person's pick.\n- `draft`: run a round, read it to your person, and what each part means.\n- `rewrite`: rewrite the accepted copy into a full script in another style, aligned to a named voice; iterate it from a previous rewrite and the person's reaction to it.\n- `feel`: record how a round reads, and what it comes down to. Also how a rewrite reads.\n- `reframe`: name how your person wants it to feel, in terms they confirm.\n- `accept`: record that your person takes a variant as the piece.\n\n## References\n\nRead one with `bungo --skill --ref <name>`.\n\n- `settings`: the rules layers: routes, modules, the fill step, the caps.\n- `json`: what `--json` carries for each command.\n- `worker`: for an agent inside a run that bungo started, not for you.\n";
// src/skill/procedures/accept.md
var accept_default = "---\nname: bungo-accept\ndescription: Record that your person takes one variant of a round as the piece.\n---\n\n# Accept\n\nAccepting is your person's decision. You record it only when they said which\nvariant they take.\n\n```text\nbungo accept --story <id> --variant <id> --relayed-from chat --verbatim \"<their exact words>\"\n```\n\n- `--variant` is the variant they named: its id (`v2`) or its number. If\n  they did not say which, ask. Do not choose for them.\n- `--verbatim` is what they said when they accepted it.\n- bungo writes the accepted text to\n  `story-roadmap/stories/<id>/accepted/copy.md` and records the acceptance.\n  It publishes nothing: publishing is your person's to do.\n- If the round was written from words nobody confirmed, the output starts\n  with a note for your person. Read it to them.\n\nIt works at any round, and at the round cap it is one of the two things\nyour person can do (the other is to change the cap).\n\nTo reopen an accepted piece, your person says what should change, and you\nrelay it with `bungo feel`. See the procedure `feel`.\n";
// src/skill/procedures/draft.md
var draft_default = "---\nname: bungo-draft\ndescription: Run one draft round with bungo, read it to your person, and know what each part of it means.\n---\n\n# Draft\n\n```text\nbungo draft --story <id> --dry-run\nbungo draft --story <id>\n```\n\nIt runs in the foreground until the round is written and reviewed. Progress\nis on stderr; the round is on stdout. Let it run: a round takes ten to\nforty minutes, and longer with the fill step. Nobody is asked anything.\n\n## What runs\n\n| Step      | What it does                                                                                   |\n| --------- | ---------------------------------------------------------------------------------------------- |\n| `brief`   | a reader card, and a check of what the material explains and what it only names (the gaps)     |\n| `fill`    | only with the fill step on and a gap found: an agent fetches the original sources for the gaps |\n| `recheck` | only when something was fetched: another agent says whether each gap is now explained          |\n| `write`   | a writer writes two or three variants                                                          |\n| `review`  | a reviewer that did not write them gives notes and three or four directions                    |\n\nWith the modules `research`, `outline` and `fact_check` on, their steps run\nin the same round.\n\n## If it stops\n\nRun the same command again. Finished steps are kept, a step still at work\nis picked up, and nothing is started twice.\n\n- exit 3, `still_working`: an agent is still at work. Run it again to keep waiting.\n- exit 1, `draft_step_rejected`: bungo rejected what an agent handed in; the\n  reasons are listed, each with the limit and what was handed in. Run it\n  again for another attempt of that step only: the next attempt is told\n  these reasons, word for word. Every limit is already in each step's\n  prompt; `bungo draft --story <id> --dry-run --json` shows the first\n  step's prompt (`prompt`).\n- exit 1, `agent_not_started`: an agent never got to work. Its screen is\n  printed. Fix what it shows, then run it again.\n- exit 1, `agent_trust_prompt`: an agent sat at a folder-trust or permission\n  dialog that bungo has no safe answer for, or that stayed open after bungo\n  answered it, so bungo ended it at once. bungo answers only the folder-trust\n  dialog it knows for claude and agy, in the run dir it made, and only once\n  the trust option is selected on screen. Tell your person which agent and\n  which screen. Do not change the agent's own settings to get past it.\n- exit 3, `waiting_for_reaction`: the last round has no reaction yet. Ask\n  your person how it reads. See the procedure `feel`.\n- exit 3, `round_cap_reached`: tell your person. They accept one, or they\n  raise the cap.\n- exit 2: a setting is missing. The message says which. See the reference `settings`.\n\n## Read the round to your person\n\n`bungo round --story <id>` prints the latest round again at any time.\nShow your person these parts, in this order, and say what each is:\n\n1. **Reader card.** Who the piece is written for. An agent wrote it from\n   their goal and the material; it is not their words. Ask whether that is\n   the reader they mean.\n2. **Fetched for the gaps** (when the fill step ran). For each gap: the\n   source, its address, where in it, and the passage. bungo found each\n   passage in the copy of the source the fetching agent saved; it did not\n   open the source itself. Give your person the addresses.\n3. **Material check.** What is explained, and the gaps that are left, each\n   with why. Gaps are left out of the piece, and the round ends with a\n   `LEFT OUT` block that says so: how many, which, and why nothing filled\n   them. Say it to your person plainly: these are in no variant. They can\n   attach material that explains one, switch the fill step on, or say the\n   piece does not need it. Once they have reacted, that list is history:\n   `next` says so and names the material attached since. Do not tell\n   anyone to leave those gaps out of the next round; its own brief decides\n   what is still a gap.\n4. **The variants**, in full, each with its one line on what it tries. Do\n   not shorten or rewrite them.\n5. **The reviewer's notes**, and what it rejected: terms used and never\n   explained, rhetorical lines with no real quote behind them.\n6. **The directions** the next round could take, with their numbers.\n\nThen ask: how does it read? Do not suggest an answer.\n\n## What you do not do with a round\n\n- Do not pick the variant, fix a line or merge two variants.\n- Do not start the next round. `bungo draft` refuses until your person has\n  said how this one reads.\n- Do not treat the reviewer's notes as a verdict. Nothing passed or failed;\n  your person decides by how it reads.\n";
// src/skill/procedures/feel.md
var feel_default = "---\nname: bungo-feel\ndescription: Record how your person says a draft round reads, in their own words, and what those words come down to.\n---\n\n# Feel\n\nYour person read the round and told you how it reads. Record it.\n\n## 1. Their words\n\n```text\nbungo feel --story <id> --relayed-from chat --verbatim \"<their exact words>\" [--direction \"<number or id of a direction, or their own words>\"]\nbungo feel --story <id> --relayed-from chat --verbatim-file <path> [--direction ...]\n```\n\n- `--verbatim` is what they said about the round, exactly: every sentence,\n  in their language, with their typos. Use `--verbatim-file` for long words\n  or words with quotes in them.\n- `--direction` only when they chose one: the number or id of one the\n  reviewer offered, or a direction in their own words. Leave it out when\n  they chose none; their words are then the direction.\n- `--relayed-from` says where they said it.\n\nThis counts exactly as if they had typed it at a terminal: the next round is\nwritten from it, and it goes into the project's voice log.\n\n## 2. What the words come down to\n\nWhen the project routes an extractor (`feel.extractor`), bungo then has an\nagent read the words and propose entries in five fields: how they read the\nmaterial, why they decided, rhetoric they want and what it is tied to, a\nversion of their own, and what they say they have not seen. The entries are\nprinted with numbers and their full text, each next to the words it was\ntaken from, and a `?` line is a question for a field that came back empty.\n\nRead the entries back to your person and ask which are right. Nothing\ncounts until they say so. Then relay what they decided, each entry named\nby its text as you read it back (what follows its number, up to the first\nline marked with a dot; with `--json`, `proposal.items[].text`), with the\nwords in which they answered:\n\n```text\nbungo feel --story <id> --relayed-from chat --verbatim \"<the words in which they answered>\" --keep-text \"<an entry's text>\" --edit-text \"<another entry's text>=<their wording>\" --add \"rationale=<their words>\"\nbungo feel --story <id> --relayed-from chat --verbatim \"<the words in which they answered>\" --no-entries\n```\n\n- `--keep-text \"<the entry's text>\"`: an entry they said is right, once per entry.\n- `--edit-text \"<the entry's text>=<their words>\"`: an entry they reworded.\n- `--add \"<field>=<their words>\"`: something they added, or their answer to\n  a `?` line. Fields: `material_reading`, `rationale`, `rhetoric`,\n  `own_version`, `blind_spots`. With `--needs-source-quote`, an added\n  `rhetoric` entry asks that every rhetorical line rest on a real quote.\n- `--no-entries`: they keep none.\n- An entry you do not name is dropped. Do not keep one for them.\n- The text is matched exactly, apart from spacing. One that names no entry\n  of the latest proposal, or two, is refused and the entries are listed\n  again: read those back to your person and ask again.\n\nYou may skip this step: `bungo draft` then writes the next round from their\nwords alone.\n\n## Named terms for how it should feel\n\nWhen the project routes a reframer of its own (`feel.reframer` or\n`reframer`; the extractor's route does not start it), bungo then has it read\nthe same words. It prints either nothing to\nreframe, with the reason, or 2 to 4 numbered terms, each next to the words\nit names. Read those back too, and relay what your person decides with\n`bungo reframe`: see the procedure `reframe`. Decide the terms before\n`bungo draft`: once the next round is written they are refused\n(`no_open_reaction`), and the proposal is lost for that reaction.\n\n## 3. The next round\n\n```text\nbungo draft --story <id>\n```\n\n## How a rewrite reads\n\nWhen your person read a rewrite — a full script, not a draft round — their\nreaction goes on that rewrite, not on the round:\n\n```text\nbungo feel --story <id> --rewrite <rewrite id> --relayed-from chat --verbatim \"<their exact words>\" [--direction \"<their words>\"]\n```\n\n- The words are recorded exactly as they said them, and go into the\n  project's voice log, the same as a reaction to a round. They do not move\n  the draft loop: the draft loop's next step does not change.\n- The alignment step offers no directions, so `--direction` is only their\n  own words when they gave a direction; leave it out when they chose none,\n  and their words are the direction.\n- No extractor runs for a rewrite reaction, and there are no entries to\n  decide: `--keep-text`, `--edit-text`, `--add`, `--no-entries`,\n  `--needs-source-quote`, `--run`, `--drop` and `--replay` are refused with\n  `--rewrite`. The words are the direction, carried verbatim into the next\n  rewrite.\n- The next rewrite from that rewrite:\n\n```text\nbungo rewrite --story <id> --style <word> --from-rewrite <rewrite id>\n```\n\nIt starts from the previous script and changes only what the person asked\nto change. Without a reaction to that rewrite on record it refuses; record\none first.\n\n## A proposal that was never decided\n\nThe entries an agent proposed are held in a run until the person decides\nthem. If the piece was accepted first, or the person moved on, plain\n`--keep-text` / `--no-entries` is refused with `no_entries_to_decide`, and\nthe refusal names each held run. Decide one by naming it:\n\n```text\nbungo feel --story <id> --run <run id> --relayed-from chat --verbatim \"<the words in which they answered>\" --keep-text \"<an entry's text>\"\nbungo feel --story <id> --run <run id> --relayed-from chat --verbatim \"<the words in which they answered>\" --no-entries\nbungo feel --story <id> --run <run id> --drop --relayed-from chat --verbatim \"<the words in which they said to set it aside>\"\n```\n\n- `--run` takes the same entry flags as above. `--drop` takes none of them:\n  it sets the proposal aside, keeps no entry, and records the person's\n  words and where they said them.\n- Neither records a reaction. An accepted piece stays accepted, and no\n  round is written from it. What the person keeps goes into the voice log,\n  for later pieces.\n- Do not record a new reaction to get rid of a held proposal: a reaction\n  after an acceptance reopens the piece.\n- A run that is unknown (`unknown_run`), not a held run of feel for this\n  story (`run_not_held_feel`) or already decided (`run_already_decided`) is\n  refused, and nothing is recorded.\n\n## Words that were replayed earlier\n\nIf `next` or `feel` says a replay is unconfirmed (words read from a file\nwith `--replay`, which nobody confirmed), settle that first. Show your\nperson the words and ask whether they are theirs:\n\n```text\nbungo feel --story <id> --relayed-from chat --verbatim \"<their answer>\" --replayed-words mine --keep-text \"<an entry's text>\"\nbungo feel --story <id> --relayed-from chat --verbatim \"<their answer>\" --replayed-words not-mine\n```\n\n`--replay <file> --replay-source \"<where>\"` itself is for words you did not\nhear from your person yourself, such as an old log. It records them as\nunconfirmed. For what your person tells you, use `--relayed-from`.\n";
// src/skill/procedures/material.md
var material_default = "---\nname: bungo-material\ndescription: Say what a piece is about and attach what it is written from.\n---\n\n# Material\n\nA piece is written from its topic and its material: an existing script, an\noutline, notes, a transcript. The writer works from the material and does not\nstart again from the topic. Never paste material into a prompt yourself.\n\n```text\nbungo story show --story <id>\nbungo story topic --story <id> \"<what the piece is about>\"\nbungo story add-material --story <id> <path>... [--kind <word>]\nbungo story remove-material --story <id> <name|sha256>...\n```\n\n- bungo copies and hashes every file into the story's evidence. A later\n  change to the original changes nothing: attach the new file.\n- `--kind` is a free word that tells the agents what the file is: `script`,\n  `outline`, `notes`. One kind is not yours to use: `fetched` is what bungo's\n  own fill step attaches.\n- A file that is already attached, byte for byte, is not attached twice.\n\n## An earlier draft of the piece\n\nAn earlier version of the same piece is not material about the subject.\nAttach it with its own kind, so the writer is told not to copy its wording\nor structure and to follow the goal and the direction instead, and so the\nbrief does not cite it as evidence:\n\n```text\nbungo story add-material --story <id> <path> --kind prior-draft\n```\n\n## The draft to rewrite\n\nWhen your person says to take a version of the piece as the base and rewrite\nit, attach that version as the base draft:\n\n```text\nbungo story add-material --story <id> <path> --kind base-draft\n```\n\nThe writer starts from it and revises it. Every passage your person did not\nask to change stays; what to change comes from their goal, their words in\n`bungo feel` and the direction they chose. Each variant lists what it removed\nor substantially rewrote of the base draft and why, and the reviewer says\nwhere a passage went without a reason. The base draft is the piece's own\ntext, not evidence: the brief does not cite it, and a claim it states still\nneeds a passage in the other material, or it is a gap.\n\nA story has one base draft. A second is refused (`base_draft_twice`), and so\nis a base draft next to a prior draft, either way round\n(`draft_kinds_mixed`): they mean opposite things, start from this and keep\nit, against do not copy it. Both exit 2 and attach nothing. Ask your person\nwhich they mean, take the other out with `bungo story remove-material`, then\nattach the file with the kind they chose.\n\n## A file that looks like a draft\n\nA file whose name or kind holds the word `draft` (any case: `drafts`,\n`About-Draft`; or `草稿`) attached under another kind is attached with a\nwarning. Ask your person which it is: an earlier version not to copy\n(`prior-draft`) or the version to rewrite (`base-draft`), and attach it\nagain as that. A file attached as either kind never warns. A version mark\nalone, like `v2`, does not warn: a review of a draft can carry one too.\n\n## Take material out\n\n```text\nbungo story remove-material --story <id> <name|sha256>...\n```\n\nName each file as `story show` lists it, or give its sha256 or enough of\nits start to name one file. bungo writes a new revision: the removed entry\nis kept in a record on the ledger, the host's copy stays in the story's\nevidence, and earlier rounds keep citing it as history; later rounds are not\ngiven it. Removing it again changes nothing. Never edit the ledger by hand\nto take material out. A file named by the story's rules layer is taken out\nthere, by your person.\n\n## A note from your person about the piece\n\nWhen your person tells you something about this piece that is not a\nreaction to a round (a direction, a part to drop, a decision), write their\nwords into a file, say in its first lines who said it, where and when, and\nattach it with its own kind:\n\n```text\nbungo story add-material --story <id> <path> --kind direction\n```\n\nThe brief and the writer read it like any material. It is material, not\ntheir goal and not their reaction: say so to your person.\n\n## What the brief says about the material\n\nEvery round starts by checking the material: each stance, claim or term the\npiece leans on is either explained (with the passage) or a gap (named, not\nexplained). With the fill step on, bungo sends an agent to the original\nsources for the gaps and attaches what it brings back as material of the\nkind `fetched`, each passage with its address. See the procedure `draft`.\n\nA gap that stays a gap is left out of the piece. To have it in, attach\nmaterial that explains it and write another round.\n";
// src/skill/procedures/reframe.md
var reframe_default = "---\nname: bungo-reframe\ndescription: Name how your person wants a piece to feel, in terms of literary craft, rhetoric or visual design, from their own words; they confirm each term.\n---\n\n# Reframe\n\nYour person often says how a piece should feel in open words: \"make it grab\npeople\", \"warmer\", \"not so flat\". bungo can have an agent propose named terms\nfor those words, the words a writer, a rhetorician or a designer would use,\neach with a plain line of what it would mean here. Your person keeps, rewords\nor drops each. Their words are never changed: a term is filed next to them,\nas a name for a part of what they said.\n\n## 1. When it runs\n\n- After `bungo feel` records new words, bungo has the reframer read them,\n  when the project routes a reframer of its own (`feel.reframer` or\n  `reframer`). It runs after the words are on record and never holds them\n  up. Deciding a held run (`--run`, `--drop`) and a replay start none.\n- On demand, from words already on record:\n\n```text\nbungo reframe --story <id>                       (the reaction the next round answers, else the goal)\nbungo reframe --story <id> --from goal           (the goal's answers; works before the first round)\nbungo reframe --story <id> --from direction [--material <name>]\n```\n\n`--from direction` reads a note of your person's attached as material of\nkind `direction` (`bungo story add-material --story <id> <file> --kind\ndirection`). bungo reads the words from the record only. Do not pass words\nof your own; there is no flag for that.\n\n`--from feel` reads the reaction the next round answers. Once a later round\nis written, or the piece is accepted, there is none (`no_open_reaction`):\nreframe the goal or a direction note instead. A replayed reaction counts\nonce your person confirmed it is theirs.\n\nOn demand the route is `feel.reframer`, else `reframer`, else the\nextractor's. With none, `bungo reframe` stops with `no_route`. After `feel`\nonly the reframer's own route starts it, so a project that routes only the\nextractor sees `feel` as before. bungo picks no model: that is your\nperson's setting.\n\n## 2. What it prints\n\nEither nothing to reframe, with the reason (`already_specific`,\n`names_a_term`, `no_evaluative_span`): show nothing and go on; run it again\nwhen your person asks, and the reframer reads the words again. Or 2 to 4\nnumbered terms, each with:\n\n- the term: Traditional Chinese first, the English name in parentheses;\n- where it comes from: bungo's term bank, or `NEW`, an agent's term that is\n  not in the bank; say so when you read it;\n- your person's words it names, exactly as they said them;\n- what it would mean here, in one plain line;\n- for two or three candidates of one span, what tells them apart.\n\nRead the terms back to your person, each with their own words next to it,\nand ask which fit. Do not choose for them.\n\n## 3. What they decide\n\n```text\nbungo reframe --story <id> [--from ...] --relayed-from chat --verbatim \"<the words in which they answered>\" --keep-text \"<a term, as shown>\" --edit-text \"<another term, as shown>=<their words for what it means>\"\nbungo reframe --story <id> [--from ...] --relayed-from chat --verbatim \"<the words in which they answered>\" --add \"<a bank term>=<the words of theirs it names>\"\nbungo reframe --story <id> [--from ...] --relayed-from chat --verbatim \"<the words in which they answered>\" --no-terms\n```\n\n- `--verbatim` is their reply, exactly. Never a summary.\n- `--keep-text`: a term they keep, named by its text as shown (the line after\n  its number, for example `懸念 (suspense)`; with `--json`,\n  `proposal.items[].text`). Once per term.\n- `--edit-text \"<term>=<their words>\"`: a term they keep with the meaning in\n  their own words. The term and their words it names stay as they are.\n- `--add \"<bank term>=<their words>\"`: a term of the bank they named\n  themselves, and the span of their words it names. Only a bank term, as\n  `bungo reframe terms` lists it, only when their reply names it, and at\n  most 4. When no term proposal waits (none was made, or the reframer found\n  nothing to reframe), `--add` alone adds the terms they named to those\n  already kept for the same words; the earlier ones stay.\n- `--edit-text` words become one line of at most 200 characters. At a\n  terminal a longer meaning is refused with the limit and asked for again.\n- `--no-terms`: they keep none.\n- A term you do not name is dropped. Nothing is kept by default.\n- The text is matched exactly, apart from spacing. One that names no term\n  of the latest proposal, or two, is refused (`pick_mismatch`,\n  `pick_ambiguous`) and the terms are listed again.\n\n## 4. What it changes\n\n- The writer and the reviewer of later rounds are given each kept term,\n  next to the words of your person's it names. The reviewer notes, for each\n  term and variant, `answered`, `partly` or `not`. These are notes; nothing\n  is passed or failed.\n- A term about a picture (色調, 構圖, 景深 and the like) is applied to what\n  copy controls: cover or thumbnail text, on-screen text, its layout and\n  line breaks, and the image the copy asks for. The rest is a note for\n  whoever makes the picture.\n- A term is not an effect of the goal and not a technique pick. It changes\n  neither; for those see the procedure `technique`.\n- Terms for words that changed (a new reaction, a new goal, an edited note)\n  no longer count. Rounds already written do not change.\n\n## The bank\n\n```text\nbungo reframe terms\n```\n\nprints bungo's term bank: five categories (結構與節奏, 修辭手法, 視角與距離,\n文字上的畫面感, 畫面美學), each term with its id and plain meaning. It\nneeds no project and records nothing.\n";
// src/skill/procedures/rewrite.md
var rewrite_default = "---\nname: bungo-rewrite\ndescription: Rewrite the accepted copy into a full script in another style, aligned to a named person's voice.\n---\n\n# Rewrite\n\nRewrite the accepted copy (or a draft variant) into a full script in\nanother style, aligned to a named person's voice.\n\n```text\nbungo rewrite --story <id> --style <word> [--align-to <person>] [--from <variant>] [--dry-run]\nbungo rewrite --story <id> --style <word> --from-rewrite <rewrite id> [--align-to <person>] [--dry-run]\n```\n\n## What it is\n\nA draft round writes copy variants. A rewrite starts from one of them and\nwrites it again as a complete script — scenes with a picture, a voiceover,\ntiming and on-screen text — in the style the person asked for. The style is\na word, a parameter: `screenplay`, `storyboard-script`, `narration-script`,\nwhatever the person names. There is no fixed list, and bungo never branches\non it: it is a word told to the agents, the way a genre's kind is a word.\n\nThe rewrite is a loop of its own, built on the draft machinery: a brief\nfirst (the reader card and the material check, never a gate), then a writer\nstep on the script stage, then an alignment step by the reviewer's role, in\na run of its own. The writer never reviews its own rewrite. One rewrite\nrecord per invocation goes on the ledger; the script is final only when a\nperson says so.\n\n## The base\n\nThe base is the variant the person accepted. `--from <variant>` names\nanother variant of any round instead, and with no acceptance the latest\nround's `v1`. The base text is read from the round's own evidence, as the\nhost holds it — never from a file handed in now. A story with no draft\nround has nothing to rewrite: write one first.\n\n## Iterating a rewrite\n\nA rewrite is polished the way a round is: the person says how it reads,\nand the next rewrite answers them.\n\n```text\nbungo feel --story <id> --rewrite <rewrite id> --relayed-from chat --verbatim \"<their exact words>\"\nbungo rewrite --story <id> --style <word> --from-rewrite <rewrite id>\n```\n\n- `bungo feel --rewrite <id>` records their reaction to that rewrite, in\n  their own words, relayed verbatim. The alignment step offers no\n  directions, so a direction is their own words when they gave one, else\n  none; their words are the direction. No extractor runs for a rewrite\n  reaction, and there are no entries to decide. The reaction does not move\n  the draft loop.\n- `bungo rewrite --from-rewrite <id>` starts the next rewrite from the\n  previous script — read from the host's own evidence, never from a file\n  handed in now — and answers the person's open reaction to it. It refuses\n  when no reaction to that rewrite is on record. `--from` and\n  `--from-rewrite` together are refused: a rewrite starts from one base.\n- The writer changes only what the person asked to change, and keeps\n  everything else, including the voiceover where they asked for no change.\n  The fact gate holds as before: locked numbers are kept, gaps are never\n  filled, a claim the material says is wrong must not reappear.\n- There is no cap on rewrites: one rewrite per invocation, and the person\n  asks again to rewrite again. See the procedure `feel` for how a rewrite\n  reads.\n\n## Alignment: a person's voice, not the visuals\n\n`--align-to` names the person whose writing voice the rewrite aligns to —\na writer, a director, a performer. Alignment means the rewrite reads in\nthat person's voice. It does not mean the script agrees with its visuals;\nthat check is secondary, one line inside alignment.\n\nThe alignment step checks, in this order:\n\n1. **Voice.** Does the script read in the named person's voice? The\n   reviewer names concrete markers — diction, rhythm, sentence shape,\n   devices — and quotes the exact span in the script each marker rests on.\n   The host looks every span up in its own copy of the script; a span it\n   cannot find is rejected. The voice is composed as a skill, the way a\n   persona is a skill: when the project's layers declare a style skill for\n   that person, it is composed for the rewrite and align steps. When none\n   is declared, the person is named as a word and the markers stay\n   unconfirmed, never passed.\n2. **Goal.** Is the content right for the goal the person set?\n3. **Facts.** Every fact-locked number the material explains must be kept,\n   as written; a claim the material says is wrong must not reappear; a\n   claim the material does not source is invented. Gaps are listed by claim\n   id and never filled — by the writer, the reviewer or the host.\n4. **Visuals, secondary.** Each scene's visual direction must agree with\n   its words, and an on-screen text is either spoken or flagged\n   screen-only. A mismatch is a note, not a refusal.\n\nWith no `--align-to`, the alignment step checks genre and style fit, the\ngoal, the fact gate and visual consistency, and says so.\n\n## Routes\n\nThe rewrite and align steps compose for the script stage\n(`script.writer`, `script.reviewer`) when a layer declares them; otherwise\nthey use the story's copy routes. That is not a model pick and not a\ndefault route: the routes still come from the project's layers, and bungo\nstill picks no model. A role with no route at all is not dispatched.\n\n## Reading the result\n\nThe command prints the script scene by scene, then the alignment: the\nvoice fit and its notes, the goal fit, the facts the host found kept,\ndropped or invented, any voice markers whose span the host could not find\n(rejected), any markers that stay unconfirmed for want of a voice skill,\nvisual mismatches, and gaps left out. `--json` carries the same, plus the\nrewrite record, the script and the alignment in full.\n\nA rewrite whose alignment did not finish is not on record: the script is\nprinted as not yet aligned, and running the same command again finishes\nit. Finished steps are kept.\n\n## What you never do\n\n- Rewrite from a file the person hands you in chat. The base is a variant\n  on the ledger; a new base is a new draft round, or an acceptance.\n- Present the alignment's voice judgement as checked when it says\n  unconfirmed. Unconfirmed means no voice skill was composed for that\n  person; tell your person, and offer to declare one in a rules layer.\n- Accept a script for your person, or choose the style or the person to\n  align to for them. Those are theirs to name.\n";
// src/skill/procedures/setup.md
var setup_default = "---\nname: bungo-setup\ndescription: Start a bungo project or a new story, and get it ready for a first round.\n---\n\n# Setup\n\n## A new project\n\n```text\nbungo init --story <id> [--brand <id>] --topic \"<what the piece is about>\" [--material <path>]... [--genre <id>] [--max-rounds <n>]\n```\n\n`init` lays out `story-rules/`, a first story and the host config, and\nprints what is still to fill in. With `--brand`, the first story gets that\nbrand and a missing `story-rules/layers/brand/<id>.json` gets a minimal stub;\nan existing layer is never overwritten. It names no model. Before\n`bungo draft` can run, the project needs (see the reference `settings`):\n\n- filled routes for `copy.writer` and `copy.reviewer`, not `init`'s empty placeholders;\n  with `modules.outline` on, also `outline.writer` (and `outline.reviewer` on the\n  staged path): `outline.*` and `script.*` routes do not inherit `copy.*`, and a\n  bare `writer` or `reviewer` key applies to that role in every stage;\n- a round cap, `\"review_loop\": {\"max_rounds\": <n>}`;\n- a goal from `bungo setup goal` or `bungo goal --story <id>`;\n- a topic or material, from `bungo story topic` or `bungo story add-material`;\n- with the fill step on, a route for `copy.researcher` and the fill caps.\n- for `bungo setup assist`, `setup.<role>` or a bare `<role>` route in the\n  shared layer; the setup reviewer falls back to `copy.reviewer`.\n\nVoice and the scoring standard are not required for `draft`.\n\nAsk your person for the routes and caps, and write their choices into\n`story-rules/layers/shared.json`. Record the goal as below, then run `bungo lock` and\n`bungo draft --story <id> --dry-run` to see what would be assembled.\n\n## A new story in a project that exists\n\n```text\nbungo story add --story <id> --topic \"<what it is about>\" [--material <path>]... [--kind <word>] [--brand <id>] [--series <id>]\nbungo story brand --story <id> --brand <id>\n```\n\n`story add --brand` attaches a brand to a new story; `story brand` sets or\nchanges it on an existing story without a terminal. For `story brand`, the\nlayer `story-rules/layers/brand/<id>.json` must already exist.\n`bungo init --story <id> --brand <id>` can also add a story to an existing\nproject, but needs that layer and creates no stub there.\n\n## Existing skill folders\n\nRegister one small folder per skill in `story-rules/skill-sources.json`.\n`root` names a configured root, `path` the skill folder within it, `entry`\nits file (default `SKILL.md`), and `axis` is `route`, `style`, `principles`\nor `persona`. The `settings` reference has the full JSON shape.\n\nIf a kit must stay where it is, link its needed files into a small folder:\n\n```bash\nmkdir -p skills/voice\nln -s ../../brand/kit/README.md skills/voice/README.md\nln -s ../../brand/kit/host.md skills/voice/host.md\n```\n\nWith root `kit` at `skills`, the matching skill-sources entry is:\n\n```json\n\"house/voice\": { \"root\": \"kit\", \"path\": \"voice\", \"entry\": \"host.md\", \"axis\": \"style\" }\n```\n\nThe entry must resolve to a regular file. Symlinks to regular files inside\nthe project are followed; links outside the project, to directories or\nspecial files, dangling links and loops are refused. Packets freeze the\ncontent as regular files at the links' paths. Keep data files (json,\nkeyword lists, About paste), dated logs and binaries (png, mp4) out:\n`bungo lock` and the packet copy everything in the folder. Do not register\n`path: \".\"` for a whole kit. Missing relative file links warn at lock time.\n\nPut brand-specific skills in the brand layer: `house/principles` in\n`skills.principles`, `house/voice` in `stages.copy.skills.style`,\n`stages.script.skills.style` and `stages.social.skills.style`, and\n`house/youtube-ops` in both `stages.copy.roles.writer.skills.route` and\n`stages.copy.roles.reviewer.skills.route`. The reviewer judges titles,\ndescriptions and tags against that route skill too. Shared holds only\nwhat applies to every brand. Run `bungo lock` and review the diff.\n\n`bungo setup lint --skill <id>` checks a style (voice) skill. Other axes\nwarn and flag nothing: never, always and model names are normal in\nprinciples and route skills. An id that is not registered in\n`story-rules/skill-sources.json` is refused (`unknown_skill`), with the\nclosest registered ids. `bungo setup status` lints only a voice that is\nconfirmed or named with `--skill`, and says so when there is none.\n\n## The goal\n\nA round is written for a goal: who the piece is for, what they should do,\nand what they take away. It is your person's to say. No step needs a\nterminal: ask them the questions, and relay each answer word for word,\nnever a summary, a tidied version or your own wording.\n\nFor the whole project, once: the channel, the language and the three\nanswers. `bungo next` names this form when a story has no goal yet.\n\n```text\nbungo setup goal --relayed-from chat --channel \"<their words>\" --language \"<their words>\" --audience \"<their words>\" --desired-action \"<their words>\" --takeaway \"<their words>\"\n```\n\nFor one piece, when it is for someone else than the project's default:\n\n```text\nbungo goal --story <id> --relayed-from chat --audience \"<their words>\" --desired-action \"<their words>\" --takeaway \"<their words>\"\n```\n\nAn answer they do not give keeps what is already there: for a piece, its own\nearlier answer, or the project's default goal when the piece has none; for\nthe project, its goal on record. So a goal given again with only a new\ntakeaway keeps the piece's audience and action. When there is none to keep,\nit is refused (`goal_incomplete`). To go back to the project's default for\none answer, relay that answer in the person's words. Without any goal\n`bungo draft` refuses (`goal_missing`).\n\nWords that do not fit a flag (several lines, quotes) go in one JSON file\nwith `--verbatim-file <file>`, each answer under its flag's name. The file\nmust hold every answer: three for `bungo goal`, five for `bungo setup goal`.\n\n```json\n{ \"audience\": \"<their words>\", \"desired-action\": \"<their words>\", \"takeaway\": \"<their words>\" }\n```\n\nA goal takes no `--verbatim` (`goal_takes_answers`). When they say more\nabout the piece than the answers, save their exact words in a file and\nattach it as material:\n\n```text\nbungo story add-material --story <id> <file> --kind direction\n```\n\nAt a terminal, `init` may also ask: \"Record the project's default goal now?\nIt is five short answers.\" That is a convenience for a person who is there;\nthe relayed `bungo setup goal` above does the same.\n\n## Project setup that is the person's part\n\n`bungo setup status` says where project setup stands. You may run\n`bungo setup status`, `bungo setup lint` and `bungo setup assist <task>`\n(then `bungo collect --run <id>`); what an assist run writes is a proposal.\n\n`bungo setup goal`, `voice`, `keep`, `choose`, `log`, `decide`, `standard`\nand `principles` record your person's own choices. None of them is needed\nfor a first round once the story has a goal, and none needs a terminal.\n\n`voice`, `keep` and `decide` are one answer each. Show your person what the\ncommand is about (the voice, the flagged sentence from `bungo setup lint`,\nthe contradiction from `bungo setup status`), ask them, and relay their\nexact words:\n\n```text\nbungo setup voice  --skill <id> --relayed-from chat --verbatim \"<their words>\"\nbungo setup keep   --sentence <sha256 prefix> --relayed-from chat --verbatim \"<their words>\"\nbungo setup decide --flag <id prefix> --relayed-from chat --verbatim \"<their words>\"\n```\n\nA contradiction the person already decided is refused (`flag_decided`,\nexit 2) with their earlier decision and its id. When they change their\nmind, relay their new words with `--supersede`: the new decision is\ncurrent and the earlier one stays on record as superseded. A second\nrevision supersedes the current one. A flag whose sentence was reworded or\nremoved can still be decided or revised by the id `bungo setup status`\nshowed for it.\n\n```text\nbungo setup decide --flag <id prefix> --supersede --relayed-from chat --verbatim \"<their words>\"\n```\n\n`choose`, `log`, `standard` and `principles` decide several things at once,\nfrom a proposal that passed its independent review. Two steps:\n\n1. Run the command with no relay, for example `bungo setup choose`. With\n   nobody at a terminal it records nothing and prints what your person\n   decides on, each item numbered and with its full text (sample lines,\n   entries, edits, standards and their bars), and the relayed form\n   (`needs_person`; `--json` has the items in `error.details.items`, each\n   with its `text`). Show all of it to your person, as printed.\n2. Relay what they picked, each item named by its text, and their reply\n   word for word in `--verbatim`. The text of an item is what follows its\n   number, up to the first line marked with a dot; copy it as it was\n   shown (from `items[].text` with `--json`). bungo matches it against the\n   latest reviewed proposal and records the picks only if every one names\n   exactly one item there. Never pick for them, and never relay a pick\n   without their reply.\n\n```text\nbungo setup choose     --relayed-from chat --pick-text \"<the line's text>\"... --verbatim \"<their reply>\"\nbungo setup log        --relayed-from chat [--keep-text \"<the entry's text>\"]... [--edit-text \"<the entry's text>=<the direction in their words>\"]... --verbatim \"<their reply>\"\nbungo setup standard   --relayed-from chat --pick-text \"<the standard's title>\" [--keep-text \"<bar text>\"]... [--drop-text \"<bar text>\"]... [--edit-text \"<bar text>=<their pass criterion>\"]... --verbatim \"<their reply>\"\nbungo setup principles --relayed-from chat --keep-text \"<the edit's text>\"... --verbatim \"<their reply>\"\n```\n\nThe text is matched exactly, apart from spacing and line breaks: no\nabbreviation, no part of it, no change of case. A number or an id is not\ntaken. When the text names no item (`pick_mismatch`) or two\n(`pick_ambiguous`), nothing is recorded and bungo lists the items proposed\nnow: the proposal may have changed since your person saw it, so show them\nthe new items and ask again. Never re-pick for them from the new list.\n\nWhat is not named is not chosen, as at a terminal: a pair not picked is set\naside, an entry not kept is not filed, an edit not kept is not made. When\nthey want none: `--pick-none` for `choose` and `standard`, `--no-entries`\nfor `log` and `principles`. For a standard, name every one of its bars\nonce: `--keep-text` when it stays as shown, `--drop-text` when it goes,\n`--edit-text` with their own pass criterion (`bar_not_named` otherwise). A\nrelay that names no choice is refused (`decision_required`), and so is a\nchoice named without a relay (`relay_needs_source`).\n\nThe staged path's gates work the same way as `voice`:\n\n```text\nbungo approve --story <id> --gate <gate> --relayed-from chat --verbatim \"<their words>\"\n```\n\n## Check before the first round\n\n```text\nbungo next --story <id>\nbungo draft --story <id> --dry-run\n```\n\nThe dry run prints everything a round is assembled from and starts nothing.\n";
// src/skill/procedures/technique.md
var technique_default = "---\nname: bungo-technique\ndescription: Suggest technique principles for the effect your person wants a piece to have, show them with their reasons and conflicts, and record the ones your person picks.\n---\n\n# Technique principles\n\nA technique principle is advice for one effect a piece should have, such as\na stranger clicking on it or a reader staying to the end. Your person names\nthe effect. bungo suggests the techniques that help it, says why each one\nfits and where it conflicts with what your person said, and records the ones\nyour person picks. Your person owns the piece and the choice. A technique is\nused in a round only after your person picks it.\n\n## What you do without asking, and what needs your person\n\nYou can run these at any time. They read the record and change nothing:\n\n- `bungo technique list [--story <id>] [--effect <name>]` lists the\n  techniques the project offers and the effects they help.\n- `bungo technique suggest --story <id> [--effect <name>]` ranks the\n  techniques for one piece. Without `--effect` it uses the effects of the\n  piece's goal.\n\nThese record your person's own words, so they need your person:\n\n- `bungo goal --story <id> --relayed-from chat --effect <name>` records the\n  effect they want. Use the effect name exactly as `list` shows it.\n- `bungo technique pick` records which techniques they want to use.\n\n## The flow\n\n1. Your person says what the piece should do to people. Show them the\n   effects that `bungo technique list` prints and ask which one they mean.\n   Relay the name they choose with `bungo goal --effect`. Their other goal\n   answers stay as they were.\n2. `bungo goal` prints the suggestion at once. `bungo technique suggest`\n   prints it again.\n3. Read the suggestion to your person in the order it is printed. It starts\n   with the recommendation. Then each technique has the effect it helps,\n   when it fits, when it does not fit, what it needs from the material, the\n   evidence and the source, its place in the order, and any conflict.\n4. Ask which ones they want to use. Then relay their answer:\n\n```text\nbungo technique pick --story <id> --relayed-from chat --pick-text \"<the title, as shown>\" --verbatim \"<their exact words>\"\nbungo technique pick --story <id> --relayed-from chat --pick-text \"<title>\" --skip-text \"<title>\" --verbatim \"<their exact words>\"\nbungo technique pick --story <id> --relayed-from chat --pick-none --verbatim \"<their exact words>\"\n```\n\n- Name each technique by its title, word for word as it was shown. A title\n  that matches no technique, or two, is refused and nothing is recorded.\n- `--skip-text` records that your person set a technique aside. Use it only\n  when they said so. What they did not mention is neither picked nor set\n  aside.\n- `--verbatim` holds your person's reply. Pass on exactly what they said, not\n  a summary or your own wording.\n- `--pick-none` clears an earlier pick. Later rounds then use no technique.\n\nAfter a pick, run `bungo draft --story <id>`. The writer and the reviewer of\nthat round, and of later rounds, are given the picked techniques. Rounds that\nwere already written do not change.\n\n## How the order is made\n\nThe order comes from your person's own decisions in earlier pieces of the\nsame brand. A technique they picked again after a round used it, or one whose\nround they accepted, moves up. A technique they set aside moves down. When\nthere is no earlier decision, the order is the order the project's rules\nlayers list the techniques in, and the suggestion says so. Tell your person\nthat their picks and set-asides shape later suggestions.\n\nWhat your person said in `bungo feel` after a round that used a technique is\nprinted next to it. It is not scored. bungo does not guess from their words\nwhether a technique worked; their pick, their set-aside and their acceptance\nsay that.\n\n## Conflicts and withheld techniques\n\n- A conflict means a technique works against something your person said: a\n  phrase in their goal or in their confirmed feedback, or an earlier choice\n  to set it aside. Read the conflict to them with the technique. The\n  technique is still offered, and the other suggestions stay as they are.\n  Your person decides.\n- bungo finds a conflict only when the technique's own phrase is in your\n  person's words. Read each \"does not fit when\" line against their goal too,\n  and point out a conflict that bungo did not find.\n- A technique that needs something from the material is withheld while the\n  piece has no material. The suggestion says what it needs. Attaching the\n  material (procedure `material`) brings it back.\n- A technique that is not locked, or that changed since the lock, is\n  withheld with the reason. The lock is your person's setting: tell them\n  what the message says.\n\n## When things are missing\n\n- No effect on the goal: `suggest` exits 3 and lists the effects. Ask your\n  person which one they want, or show them a preview with `--effect`.\n- No technique offered: the project's rules layers offer none. Offering\n  techniques is a project setting. Tell your person; see the reference\n  `settings`.\n- An effect name that is not listed is refused with the list. Use a listed\n  name.\n";
// src/skill/references/json.md
var json_default = "---\nname: bungo-json\ndescription: What bungo prints with --json, command by command.\n---\n\n# --json\n\nEvery command takes `--json` and then prints one JSON document on stdout:\n`{\"ok\": true|false, \"exit\": <code>, ...}`. On an error it carries\n`\"error\": {\"code\", \"message\", \"details\"}`. Progress stays on stderr.\n\n| Command                 | Keys worth reading                                                                                                                                                                                 |\n| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |\n| `next`                  | `draft.next` (`draft`, `feel`, `cap`, `accepted`), `draft.command`, `draft.rounds`, `draft.left_out`, `draft.previous_left_out`, `modules`, `warnings`                                             |\n| `status`                | the runs bungo knows about, with their state                                                                                                                                                       |\n| `story show`            | `topic`, `genre`, `modules`, `material`, `removed_material`, `draft` (with `left_out`, `previous_left_out`)                                                                                        |\n| `story remove-material` | `removed`, `already_removed`, `cited_by`, `record`, `revision`, `material` (what is left)                                                                                                          |\n| `draft`                 | `round`, `variants` (id, approach, full text), `review`, `reader`, `material_check`, `gaps`, `left_out`, `fill`, `reader_value`, `rejected_terms`, `rhetoric_check`, `next`                        |\n| `draft --dry-run`       | `assembly` (routes, modules, caps, steps), `packet` and `prompt` of the first step, `fill` (how the fetching agent would be started)                                                               |\n| `rewrite`               | `rewrite` (the record), `script` (scenes, timing_seconds), `alignment`, `facts` (kept, missing, invented), `voice_markers_found`, `voice_markers_missing`, `voice_markers_unconfirmed`, `assembly` |\n| `rewrite --dry-run`     | `assembly` (routes, modules, steps), `packet` and `prompt` of the first step                                                                                                                       |\n| `round`                 | the same as `draft`, for a round that is already written                                                                                                                                           |\n| `feel`                  | `reaction`, `proposal` (the entries to read back, in order), `feedback`, `draft.next`; with a reframer of its own, `reframe` (`proposal`, or the record) and `reframe_problem`                     |\n| `reframe`               | `from`, `words_sha256`, `route_key`, `proposal` (`kind` `terms` with `items`, or `none` with `reason`), `reframe` (the record, once decided)                                                       |\n| `reframe terms`         | `categories`, `terms` (each `id`, `category`, `zh`, `en`, `meaning`, `meaning_en`, `hints`)                                                                                                        |\n| `accept`                | `acceptance`, `output` (where the accepted text is)                                                                                                                                                |\n| `goal`                  | `goal` (with `effects`), `suggestion` when the goal names an effect                                                                                                                                |\n| `technique list`        | `effects` (each `name` and its `techniques`), `techniques` (each `skill`, `title`, `effects`, `fits`, `not_for`, `evidence`, `source`, `problem`)                                                  |\n| `technique suggest`     | `effects`, `suggestion` (`offered`, `withheld`, `ordered_by`), `choice` (the latest pick, or null)                                                                                                 |\n| `technique pick`        | `choice` (`offered`, `picked`, `set_aside`, `words`, `source`), `revision`                                                                                                                         |\n\nIn `draft` and `round`:\n\n- `reader`: the reader card. `material_check`: every claim with `status`\n  `explained` (with `material` and `quote`) or `gap` (with `missing`, `get`).\n  `gaps` is the gaps alone.\n- `left_out`: the gaps the writer was told to leave out because nothing\n  explains them, with `because` `fill_off` (nothing was fetched) or\n  `not_filled` (a fetch ran and did not fill them). Null when none was left\n  out. Tell your person: these are not in any variant. `next` and\n  `story show` carry the same for the latest round under `draft.left_out`\n  while that round waits for your person (or is at the cap, or accepted).\n  Once they have reacted and a new round is next, `draft.left_out` is null\n  and the old list is `draft.previous_left_out`, with\n  `material_added_since`: history, given the material that round had. It\n  is not an instruction: the next round's brief checks the material again,\n  and its writer leaves out only what that brief still finds unexplained.\n- `fill`: `state`, `attempts`, and `gaps`, each with `status` `filled` (and\n  `passages`: `source.url`, `source.title`, `where`, `quote`,\n  `source.retrieved_at`) or `unfilled` (and `why`, `note`), and what bungo\n  `rejected`. Null when nothing was fetched.\n- `review.directions`: the directions, in the order their numbers follow.\n\nA source of a person's words is `{\"kind\": \"human\"}` when typed at a\nterminal, `{\"kind\": \"relayed\", \"said_at\", \"words_sha256\"}` when you relayed\nthem, and `{\"kind\": \"replay\", ...}` for unconfirmed words read from a file.\nThe same source is on the project's default goal, the scoring standard, the\nvoice-log entries and the principles updates that `bungo setup` records.\nFor a goal, `words_sha256` is the digest of the answers that were given, as\na JSON list of `[key, words]` pairs.\n\n`bungo setup choose`, `log`, `standard` and `principles` refused for want of\na terminal (`needs_person`) carry in `error.details` what the person decides\non: `pairs`, `entries`, `candidates` or `edits`, and `items`, each with its\n`number` and its full `text` (a standard's items hold its `bars`, each with\nits own `number` and `text`). A relayed pick names an item by that `text`.\n`bungo feel` prints the extractor's entries the same way, in\n`proposal.items`, and `bungo reframe` its terms, in `proposal.items`\n(each with `text`, `origin`, `quote`, `meaning`). A pick that names no item of the latest proposal, or two,\nis refused (`pick_mismatch`, `pick_ambiguous`), and `error.details.items`\nholds the items proposed now.\n\nA record made from a relayed pick holds what was matched, as the person was\nshown it: `picked: {\"text\", \"matched_by\": \"content\"}` on a voice-log entry\nand on a confirmed principle edit, `picked` with `bars` on the scoring\nstandard, and `picked: [{\"entry\", \"text\", \"matched_by\"}]` on a feedback\nrecord.\n\nIn `technique suggest` (and `goal` with an effect), each item of\n`suggestion.offered` has `rank`, `skill`, `title`, `serves` (the effects\nasked for that it helps), `fits`, `not_for`, `requires`, `evidence`,\n`source`, `score` and `why_here` (why it stands where it stands), `history`\n(`kept`, `accepted`, `dropped`, `set_aside`, and `said`: what the person said\nin `feel` after a round that used it, never scored) and `conflicts` (each\nwith `kind` `stated` or `set-aside`, `where`, `quote`). `ordered_by` is\n`layers` when no earlier decision of the person's changed the order.\n`withheld` lists what is not offered, with `code` (`no_material`,\n`unavailable`) and `why`. `bungo technique pick` refused for want of a\nterminal (`needs_person`) carries the techniques in `error.details.items`,\neach with its `number` and its `text` (the title). A relayed pick names a\ntechnique by that `text`.\n";
// src/skill/references/settings.md
var settings_default = "---\nname: bungo-settings\ndescription: The settings of a bungo project that a draft round needs, and where they live.\n---\n\n# Settings\n\nThey live in the project's rules layers, `story-rules/layers/`: `shared.json`\nfor the whole project, then `brand/`, `series/` and `story/` layers on top.\nThe more specific layer wins. They are your person's choices: change one\nonly when they tell you to, and tell them what you changed. After changing a\nskill, run `bungo lock`.\n\nBefore `bungo draft`, fill the `copy.writer` and `copy.reviewer` routes\n(`init` writes empty placeholders), set `\"review_loop\": {\"max_rounds\": <n>}`\nin a rules layer, record a goal with `bungo setup goal` or\n`bungo goal --story <id>`, and give a topic or material with `bungo story topic` or\n`bungo story add-material`. Voice and the scoring standard are optional for\n`draft`. With fill on, also set the `copy.researcher` route and fill caps.\n\nAt a terminal, `init` may ask: \"Record the project's default goal now? It is\nfive short answers.\" It can be skipped. Without a terminal, the project's\ndefault goal is relayed word for word with `bungo setup goal --relayed-from`\nand its five answer flags, and a piece's goal with `bungo goal --story <id>`;\nthe `setup` procedure has both.\n\nbungo starts every agent through hc, and supports hc 0.1.23 or later. Check\nwith `hc --version`; update with `hc update`, which keeps running terminals.\nOn an older hc a run still starts, and each step prints a warning that is\nalso kept in the run's `warnings`; tell your person, and leave the update to\nthem when other work shares the same hc.\n\n`bungo init --brand <id>` and `bungo story add --story <id> --brand <id>`\nattach a brand to a new story. Fresh `init` writes a missing brand layer as\na stub. To set or change an existing story's brand without a terminal:\n`bungo story brand --story <id> --brand <id>`. The layer at\n`story-rules/layers/brand/<id>.json` must already exist, as it must when\n`init` only adds a story to an existing project.\n\n## Routes: which agent does what\n\n```json\n\"routing\": {\n  \"copy.writer\":     { \"kind\": \"<agent cli>\", \"model\": \"<model>\", \"effort\": \"<effort>\", \"permission_mode\": \"auto\" },\n  \"copy.reviewer\":   { \"kind\": \"<agent cli>\", \"model\": \"<model>\", \"effort\": \"<effort>\" },\n  \"copy.researcher\": { \"kind\": \"<agent cli>\", \"model\": \"<model>\", \"effort\": \"<effort>\" },\n  \"feel.extractor\":  { \"kind\": \"<agent cli>\", \"model\": \"<model>\", \"effort\": \"<effort>\" },\n  \"feel.reframer\":   { \"kind\": \"<agent cli>\", \"model\": \"<model>\", \"effort\": \"<effort>\" }\n}\n```\n\n- `permission_mode` is optional on a route: `\"auto\"`, `\"acceptEdits\"` or\n  `\"bypassPermissions\"`. When a route names none, the mode is `\"auto\"`.\n  `auto` approves edits and safe commands in the run dir the host made;\n  it never silently turns on bypass mode. `bypassPermissions` is explicit\n  only: a project that names it has said so in its own rules layer, and\n  bungo never invents it. An unknown value is refused as a config error\n  before any agent starts. Mapping: claude `auto` is permission-mode auto,\n  `acceptEdits` is permission-mode acceptEdits, `bypassPermissions` is\n  dangerously-skip-permissions; codex `auto` and `acceptEdits` run\n  sandboxed to the workspace and never ask, `bypassPermissions` is\n  dangerously-bypass-approvals-and-sandbox; agy `auto` is mode auto,\n  `acceptEdits` is mode accept-edits, `bypassPermissions` is\n  dangerously-skip-permissions. Agy's mode is an execution mode, not\n  claude's permission mode: the name is shared, the mechanism is not.\n  Agy's auto needs the terminal sandbox, so on a machine where the sandbox\n  is unavailable it warns and falls back to default mode, which asks before\n  every command; in a headless run those asks are auto-denied, so the agy\n  adapter also passes a per-session allow rule for commands in the run\n  dir, for that run only and never saved.\n\n- `kind` is the agent CLI: `claude`, `codex` or `agy`. A key may be written\n  without the stage (`\"writer\"`): a bare key applies to that role in every\n  stage. A stage key does not reach another stage: `outline.*` and\n  `script.*` routes (`outline.writer`, `outline.reviewer`, `script.writer`)\n  do not inherit `copy.*`.\n- `copy.writer` writes the variants. `copy.reviewer` makes the brief, the\n  re-check and the review. `copy.researcher` runs the fill step (and the\n  `research` module). `feel.extractor` reads a reaction for entries; without\n  it the words are recorded and nothing is taken from them.\n- `feel.reframer` proposes named terms for how the person wants a piece to\n  feel. For `bungo reframe` bungo looks up `feel.reframer`, then\n  `reframer`, then the extractor's route (`feel.extractor`, `extractor`),\n  and says which key it used; with none it stops with `no_route`. After\n  `bungo feel` only `feel.reframer` or `reframer` starts it: a project that\n  routes only the extractor sees `feel` as before.\n- Setup work (`bungo setup assist`) is routed from the shared layer,\n  `story-rules/layers/shared.json`: `setup.<role>` first, then the bare\n  `<role>`. The setup reviewer then falls back to `copy.reviewer`, and the\n  output says so; an explicit `setup.reviewer` always wins. No other setup\n  role and no other stage falls back. With none of them set, `setup assist`\n  stops with `no_route` and names `setup.<role>` and the file to add it to.\n- bungo never picks a model. The one fallback is a key of the project's own\n  routing, never another agent or model of bungo's.\n\n## Caps\n\n```json\n\"review_loop\": { \"max_rounds\": 3 },\n\"fill\": { \"max_attempts\": 2, \"max_gaps\": 8 }\n```\n\n- `max_rounds`: how many rounds are written. At the cap the person accepts\n  one, or raises it.\n- `fill.max_attempts`: how many times one round may send an agent to fetch,\n  counting attempts whose result was rejected. `fill.max_gaps`: how many\n  gaps one fetch is given; the rest stay gaps.\n\n## Modules\n\n```json\n\"modules\": { \"fill\": true, \"research\": false, \"outline\": false, \"fact_check\": false, \"rewrite\": false }\n```\n\nEvery module is off unless a layer switches it on, for the project, for a\ngenre (`\"genres\": {\"<id>\": {\"modules\": {...}}}`) or for one story.\n\n- `fill`: after the brief, an agent with network access fetches the\n  original sources for the gaps. It needs the `copy.researcher` route and\n  the `fill` caps. Switch it off for a genre that has no sources.\n- `research`, `outline`, `fact_check`: steps before and after the writer.\n  `outline` is written by the `outline.writer` route, not `copy.writer`; with\n  no `outline.writer` and no bare `writer`, `draft` stops with `no_route` and\n  names the key to add.\n- `rewrite`: the steps of `bungo rewrite` (the rewrite writer and the\n  align reviewer on the script stage). The command itself is the opt-in:\n  it runs when a person asks for a rewrite, and the module switch does not\n  gate it. It is listed here so a project can name it in its layers.\n\n## Genres and skills\n\nA project declares its genres under `\"genres\"` and names one with\n`\"genre\"`. A genre can carry its own principle skills and switch modules.\nSkills sit on four axes: `route` (what a step does), `style` (the voice),\n`principles` (quality floors), `persona` (how an agent talks to the person).\nbungo ships none; the project composes them by layer.\n\n## Technique principles\n\nA technique principle is a `principles` skill whose entry file has a\n`technique:` block in its front matter. A layer offers techniques by id:\n`\"techniques\": [\"house/stakes-title\", \"house/proof-first\"]`. Lists are\nunions over shared, brand, series and story, so a brand or a series can add\nits own. Offering a technique composes it nowhere: only a person's pick\n(`bungo technique pick`) gives it to the writer and the reviewer of a story's\nlater rounds. The block holds one `key: value` per indented line:\n\n```text\n---\nname: stakes-title\ndescription: Put what was at stake in the title, when the piece shows it.\nmetadata:\n  axis: principles\ntechnique:\n  title: Put what was at stake in the title\n  effects: click\n  fits: The piece is about a cost, a near miss or a mistake that the material shows.\n  not_for: The piece is a plain win, or the material does not show the problem.\n  requires: The material shows the problem, the cost or the mistake the title names.\n  evidence: verified (one study of headline tests); the examples are successes only\n  source: The author, \"The title of the article\", 2026-12-02, https://example.com/article\n  clashes: positive only | no negativity\n---\n```\n\n`title`, `effects`, `fits`, `not_for`, `evidence` and `source` are required.\n`effects` is a comma-separated list of effect names (lowercase letters,\ndigits and hyphens); bungo has no list of its own, and `bungo technique\nlist` shows the names the offered techniques use. `requires` says what the\nmaterial has to hold so the technique does not mislead the reader; while a\nstory has no material, such a technique is withheld. `clashes` holds\nphrases, separated by `|`, that mark a stated preference the technique works\nagainst; a phrase found in the person's goal or confirmed feedback is shown\nas a conflict. Register and lock the skill like any other.\n\n## Register an existing skill folder\n\nUse small skill folders. If an existing kit must not move, link only the\nneeded files into them:\n\n```bash\nmkdir -p skills/voice skills/youtube-ops\nln -s ../../brand/kit/README.md skills/voice/README.md\nln -s ../../brand/kit/host.md skills/voice/host.md\nln -s ../../brand/kit/upload-defaults.md skills/youtube-ops/upload-defaults.md\n```\n\nRegister them in `story-rules/skill-sources.json`, alongside `house`:\n\n```json\n{\n  \"schema\": \"bungo-skill-sources/v1\",\n  \"roots\": {\n    \"house\": { \"kind\": \"in-repo\", \"path\": \"story-rules/skills\" },\n    \"kit\": { \"kind\": \"in-repo\", \"path\": \"skills\" }\n  },\n  \"skills\": {\n    \"house/voice\": { \"root\": \"kit\", \"path\": \"voice\", \"entry\": \"host.md\", \"axis\": \"style\" },\n    \"house/principles\": { \"root\": \"house\", \"path\": \"principles\", \"axis\": \"principles\" },\n    \"house/youtube-ops\": {\n      \"root\": \"kit\",\n      \"path\": \"youtube-ops\",\n      \"entry\": \"upload-defaults.md\",\n      \"axis\": \"route\"\n    }\n  }\n}\n```\n\n`root` names a configured root relative to the project. `path` is the skill\nfolder inside it; `entry` is its file, defaulting to `SKILL.md`. `axis` is\n`route`, `style`, `principles` or `persona`; the id's prefix does not choose\nthe root. The entry must resolve to a regular file. Symlinks to regular\nfiles inside the project are followed; links outside the project, to\ndirectories or special files, dangling links and loops are refused.\nPackets freeze the target content as regular files at the links' paths.\n\nKeep data files (json, keyword lists, About paste), dated logs and binaries\n(png, mp4) out of skill folders. `bungo lock` and the packet copy everything\nin the folder. Do not register `path: \".\"` for a whole kit. Relative links\nto files missing from the locked tree warn.\n\nBrand-specific principles, route and style skills belong in the brand\nlayer, `story-rules/layers/brand/<id>.json`. For example:\n\n```json\n\"skills\": { \"principles\": [\"house/principles\"] },\n\"stages\": {\n  \"copy\": {\n    \"skills\": { \"style\": [\"house/voice\"] },\n    \"roles\": {\n      \"writer\": { \"skills\": { \"route\": [\"house/youtube-ops\"] } },\n      \"reviewer\": { \"skills\": { \"route\": [\"house/youtube-ops\"] } }\n    }\n  },\n  \"script\": { \"skills\": { \"style\": [\"house/voice\"] } },\n  \"social\": { \"skills\": { \"style\": [\"house/voice\"] } }\n}\n```\n\nThe reviewer judges titles, descriptions and tags against the route skill\ntoo. Shared holds only what applies to every brand. Run `bungo lock` and\nreview the diff.\n\n`bungo setup lint --skill <id>` checks a style (voice) skill. Other axes\nwarn and flag nothing: never, always and model names are normal in\nprinciples and route skills.\n\n## See what a round would be assembled from\n\n```text\nbungo draft --story <id> --dry-run\nbungo story show --story <id>\n```\n";
// src/skill/references/worker.md
var worker_default = "---\nname: bungo-worker\ndescription: For an agent that bungo started inside a run. Not for the agent that drives bungo.\n---\n\n# Inside a run\n\nYou were started by bungo in a folder of your own, with a first message\nthat names `packet/prompt.md`. That file is your whole task and the only\nauthority for it: it says what to write, what the output looks like, which\nskills to read and from which paths, and the rules that hold. Where\nanything here differs from your packet, the packet is right.\n\nWhat holds for every run:\n\n- Read `packet/prompt.md` and do exactly what it says. Read the skills it\n  lists from the paths it gives, and no others.\n- Write only inside the output folder the packet names. No other files, no\n  subfolders, no links.\n- Write `result.json` last, exactly as the packet shows it. Never copy a run\n  id, an attempt, a nonce, a digest, a goal id or a schema name into any\n  file: the host knows which attempt this is and binds your files to it.\n- Do not start other agents. Do not ask the person anything: record a\n  question you could not settle where the packet says to.\n- You cannot approve, adopt or publish anything, and you cannot record\n  anything as the person's words. The host checks your files and decides.\n- Do not run `bungo goal`, `bungo feel` or `bungo accept`. They refuse\n  inside a run.\n\nWhat each step of a draft round is for (the packet has the details):\n\n- `brief`: the reader card and the material check. Write no copy, quote the\n  material exactly, mark what it only names as a gap, look nothing up.\n- `fill`: go to the original sources for the gaps you are given. Save the\n  text of each source as you retrieved it, quote it exactly, give its\n  address and where in it the words are. What you cannot retrieve is\n  unfilled, with the reason. Never write a passage from memory.\n- `recheck`: say for each gap whether what was fetched explains it, and\n  quote the words.\n- `write`: two or three variants. Explain a thing from what you were given\n  or leave it out; never make an explanation up.\n- `review`: notes, not a verdict. You did not write the drafts and you do\n  not edit them.\n\nbungo looks every quote up itself. A quote it cannot find is rejected.\n";
// src/skill/index.ts
/**
* The guidance bungo carries for agents, read straight from the executable:
* one main skill, a procedure per part of the work, and a few references.
* The Markdown files next to this one are the source; the bundler puts their
* text into the single-file CLI, so reading them needs no network, no key
* and no project.
*/
const MAIN_SKILL = {
	name: "bungo",
	path: "SKILL.md",
	summary: "how to drive bungo, end to end",
	text: SKILL_default
};
/** A procedure per part of the work, in the order the work goes. */
const PROCEDURES = [
	{
		name: "setup",
		path: "procedures/setup.md",
		summary: "start a project or a story: layout, routes, caps, the goal",
		text: setup_default
	},
	{
		name: "material",
		path: "procedures/material.md",
		summary: "what a piece is written from, and how to attach it",
		text: material_default
	},
	{
		name: "technique",
		path: "procedures/technique.md",
		summary: "suggest technique principles for an effect, and record your person's pick",
		text: technique_default
	},
	{
		name: "draft",
		path: "procedures/draft.md",
		summary: "run a round, read it to your person, and what each part means",
		text: draft_default
	},
	{
		name: "feel",
		path: "procedures/feel.md",
		summary: "record how a round reads, and what it comes down to",
		text: feel_default
	},
	{
		name: "reframe",
		path: "procedures/reframe.md",
		summary: "name how your person wants it to feel, in terms they confirm",
		text: reframe_default
	},
	{
		name: "rewrite",
		path: "procedures/rewrite.md",
		summary: "rewrite the accepted copy into a full script in another style, aligned to a named voice",
		text: rewrite_default
	},
	{
		name: "accept",
		path: "procedures/accept.md",
		summary: "record that your person takes a variant as the piece",
		text: accept_default
	}
];
const REFERENCES = [
	{
		name: "settings",
		path: "references/settings.md",
		summary: "the rules layers: routes, modules, the fill step, the caps",
		text: settings_default
	},
	{
		name: "json",
		path: "references/json.md",
		summary: "what --json carries for each command",
		text: json_default
	},
	{
		name: "worker",
		path: "references/worker.md",
		summary: "for an agent inside a run that bungo started",
		text: worker_default
	}
];
/** A procedure by its name. */
function procedure(name) {
	return PROCEDURES.find((doc) => doc.name === name.trim().toLowerCase());
}
/** A reference by its name or by its path in the skill folder, with or without `.md`. */
function reference(nameOrPath) {
	const asked = nameOrPath.trim().replace(/^\.\//, "");
	const bare = asked.replace(/\.md$/i, "");
	return [
		...REFERENCES,
		...PROCEDURES,
		MAIN_SKILL
	].find((doc) => doc.path === asked || doc.path.replace(/\.md$/, "") === bare || REFERENCES.includes(doc) && doc.name === bare.toLowerCase());
}
// src/help.ts
/**
* What `bungo --help` and `bungo <command> --help` print. It is written for
* the agent that drives bungo: a map of the commands by stage with one line
* each, the exact arguments of one command on request, and where the longer
* guidance is (`bungo --skill`). There is no tutorial here.
*/
const RELAY$1 = "--relayed-from \"<where>\"";
const COMMAND_GROUPS = [
	{
		title: "Start here",
		commands: [{
			name: "next",
			summary: "where a piece stands and which command comes next; starts nothing",
			usage: ["bungo next --story <id>"],
			notes: ["Reads the ledger only. `draft.next` in --json is one of draft, feel, cap, accepted.", "Also reports the staged path and the skills its next step applies."]
		}, {
			name: "status",
			summary: "the runs bungo knows about; does not contact hc",
			usage: ["bungo status [--story <id>] [--run <id>]"],
			notes: []
		}]
	},
	{
		title: "Set up a project",
		commands: [
			{
				name: "init",
				summary: "lay out a project and a first story; routes are placeholders to fill in",
				usage: ["bungo init [--story <id>] [--brand <id>] [--topic <text>] [--material <path>]... [--kind <word>] [--genre <id>] [--genre-kind <word>] [--max-rounds <n>]"],
				notes: ["Names no model and sets no cap unless given one. Prints what is still to fill in.", "--brand attaches a brand; a fresh project gets a stub layer. In an existing project the brand layer must exist."],
				skill: "setup"
			},
			{
				name: "lock",
				summary: "write the skills lock from the skills on disk, or compare the two",
				usage: ["bungo lock", "bungo lock --check"],
				notes: ["The only command that writes story-rules/skills-lock.json."]
			},
			{
				name: "setup",
				summary: "project setup: its state, an agent's proposals, and the person's choices",
				usage: [
					"bungo setup status [--skill <id>]",
					"bungo setup lint [--skill <id>]",
					"bungo setup assist <task> [--skill <id>] [--story <id>] [--dry-run]",
					"    tasks: samples, samples-review, voice-check, voice-log, standard, standard-review, principles, principles-review",
					"bungo setup goal",
					`bungo setup goal ${RELAY$1} --channel "<their words>" --language "<their words>" --audience "<their words>" --desired-action "<their words>" --takeaway "<their words>"`,
					`bungo setup goal ${RELAY$1} --verbatim-file <answers.json>`,
					"bungo setup voice [--skill <id>]",
					`bungo setup voice [--skill <id>] ${RELAY$1} --verbatim "<their words>"`,
					"bungo setup keep --sentence <sha256 prefix> [--skill <id>]",
					`bungo setup keep --sentence <sha256 prefix> [--skill <id>] ${RELAY$1} --verbatim "<their words>"`,
					"bungo setup choose",
					`bungo setup choose ${RELAY$1} --pick-text "<the line's text>"... --verbatim "<their words>"`,
					`bungo setup choose ${RELAY$1} --pick-none --verbatim "<their words>"`,
					"bungo setup log",
					`bungo setup log ${RELAY$1} [--keep-text "<the entry's text>"]... [--edit-text "<the entry's text>=<their direction>"]... --verbatim "<their words>"`,
					`bungo setup log ${RELAY$1} --no-entries --verbatim "<their words>"`,
					"bungo setup decide --flag <id prefix>",
					`bungo setup decide --flag <id prefix> ${RELAY$1} --verbatim "<their words>"`,
					`bungo setup decide --flag <id prefix> --supersede ${RELAY$1} --verbatim "<their words>"`,
					"bungo setup standard",
					`bungo setup standard ${RELAY$1} --pick-text "<the standard's title>" [--keep-text "<bar text>"]... [--drop-text "<bar text>"]... [--edit-text "<bar text>=<their pass criterion>"]... --verbatim "<their words>"`,
					`bungo setup standard ${RELAY$1} --pick-none --verbatim "<their words>"`,
					"bungo setup principles",
					`bungo setup principles ${RELAY$1} --keep-text "<the edit's text>"... --verbatim "<their words>"`,
					`bungo setup principles ${RELAY$1} --no-entries --verbatim "<their words>"`
				],
				notes: [
					"status, lint and assist are an agent's to run; an assist run is collected with `bungo collect --run <id>` and is a proposal.",
					"lint checks a style (voice) skill; other axes warn and flag nothing. An id not in skill-sources.json is refused, with the closest registered ids.",
					"goal, voice, keep, choose, log, decide, standard and principles record the person's own choices, typed at a terminal or relayed: the person's exact words, never a summary. None needs a terminal.",
					"--verbatim-file <path> takes long words; for setup goal it holds the five answers as JSON (channel, language, audience, desired-action, takeaway), all of them.",
					"choose, log, standard and principles without a terminal and without a relay print what the person decides on, numbered, each item with its full text (--json: error.details.items), and the relayed form; nothing is recorded. Show it to them, then relay what they picked and their reply.",
					"A relayed pick names each item by its text, word for word as shown; spacing may differ, nothing else. It is matched against the latest reviewed proposal and recorded only if every pick names exactly one item; otherwise nothing is recorded and the items now proposed are listed (pick_mismatch, pick_ambiguous). Numbers and ids are not taken.",
					"What is not named is not chosen: a pair not picked is set aside, an entry or edit not kept is not filed or made (--pick-none, --no-entries for none). Every bar of the chosen standard is named once: kept, dropped or given their own pass criterion.",
					"decide refuses a contradiction already decided (flag_decided) and names the decision on record; --supersede records the person's new words as the current decision, and the earlier one stays on record as superseded. A flag whose sentence was reworded or removed can still be decided or revised by its id.",
					"None of them is needed for a first round once the story has a goal (`bungo goal`)."
				],
				skill: "setup"
			}
		]
	},
	{
		title: "Material",
		commands: [{
			name: "story",
			summary: "a story, its brand, its topic and what it is written from",
			usage: [
				"bungo story add --story <id> [--topic <text>] [--material <path>]... [--kind <word>] [--brand <id>] [--series <id>]",
				"bungo story add-material --story <id> <path>... [--kind <word>]",
				"bungo story remove-material --story <id> <name|sha256>...",
				"bungo story topic --story <id> <text>",
				"bungo story brand --story <id> --brand <id>",
				"bungo story show --story <id>"
			],
			notes: [
				"Material is copied and hashed into the story's evidence; the writer works from it.",
				"The kind `fetched` is for what the fill step attaches and is refused here.",
				"The kind `prior-draft` marks an earlier version of the piece: the writer is told not to copy it and the brief does not cite it as evidence.",
				"The kind `base-draft` marks the version of the piece the person wants rewritten: the writer starts from it, keeps every passage the person did not ask to change and lists per variant what it removed or rewrote and why; the reviewer flags a drop without a reason; the brief does not cite it as evidence. One per story (`base_draft_twice`), and never together with a `prior-draft` (`draft_kinds_mixed`): both exit 2 and attach nothing.",
				"A file whose name or kind holds the word `draft` (any case) attached under another kind is warned about: ask the person whether it is a `prior-draft` or a `base-draft`.",
				"remove-material takes files out by name or sha256 (or an unambiguous start of one) with a new revision; the removed entries stay on the ledger and their copies in the evidence. Earlier rounds keep citing them; later rounds are not given them. Removing one again changes nothing. Needs no terminal.",
				"story brand takes flags only and needs no terminal; story-rules/layers/brand/<id>.json must already exist."
			],
			skill: "material"
		}]
	},
	{
		title: "The draft loop",
		commands: [
			{
				name: "goal",
				summary: "the person's goal for one piece: who it is for, what they do, what they take away",
				usage: [
					`bungo goal --story <id> [--stage <stage>] ${RELAY$1} --audience "<their words>" --desired-action "<their words>" --takeaway "<their words>" [--effect <name>]...`,
					`bungo goal --story <id> [--stage <stage>] ${RELAY$1} --verbatim-file <answers.json> [--effect <name>]...`,
					`bungo goal --story <id> ${RELAY$1} --effect <name>...   (the effect alone; the answers are kept)`,
					"bungo goal --story <id> [--stage <stage>]   (the person, at a terminal)"
				],
				notes: [
					"This is how a goal is recorded without a terminal. Relayed words are the person's exact words, never a summary. An answer left out keeps this story's earlier answer, or the project's default goal when the story has none.",
					"There is no --verbatim for a goal: each answer goes word for word in its own flag, or all three in a JSON file: {\"audience\": \"<their words>\", \"desired-action\": \"<their words>\", \"takeaway\": \"<their words>\"}. A file must hold all three.",
					"A longer note of theirs about the piece is material: bungo story add-material --story <id> <file> --kind direction.",
					"--effect names an effect the person wants the piece to have (bungo technique list shows them), exactly as listed; a person at a terminal gives it on their own command line, and without a terminal it is relayed like an answer; an unknown name is refused and nothing is recorded (effect_unknown). Effects left out keep this story's earlier ones. With an effect the technique principles that help it are suggested at once; nothing is applied until the person picks (bungo technique pick)."
				],
				skill: "setup"
			},
			{
				name: "technique",
				summary: "technique principles for the effect a piece should have: list, suggest, and the person's pick",
				usage: [
					"bungo technique list [--story <id>] [--effect <name>]...",
					"bungo technique suggest --story <id> [--effect <name>]...",
					`bungo technique pick --story <id> [--effect <name>]... ${RELAY$1} --pick-text "<the title, as shown>"... [--skip-text "<the title, as shown>"]... --verbatim "<their words>"`,
					`bungo technique pick --story <id> ${RELAY$1} --pick-none --verbatim "<their words>"`,
					"bungo technique pick --story <id>   (the person, at a terminal)"
				],
				notes: [
					"list and suggest read only and record nothing: run them without asking. suggest uses the effects of the story's goal unless --effect is given.",
					"A suggestion lists, for each technique, the effects it helps, when it fits and when it does not, its evidence and source, why it stands where it stands, and conflicts with the person's own words. A technique that needs something from the material is withheld while the story has none.",
					"The order comes from the person's own earlier picks, set-asides and acceptances in stories of the same brand; with none, it is the order the rules layers list them, and it says so.",
					"pick records the person's choice, typed or relayed: the person's exact words, never a summary. Each technique is named by its title, word for word as shown; a title that names none or two is refused and nothing is recorded (pick_mismatch, pick_ambiguous). What is not named is not chosen. --pick-none clears an earlier pick.",
					"Only a pick changes a round: the writer and the reviewer of later rounds are given the picked skills. Without a pick nothing changes.",
					"--verbatim-file <path> takes their words when they do not fit a flag."
				],
				skill: "technique"
			},
			{
				name: "draft",
				summary: "write one round, unattended: brief, fill, write, review; prints it",
				usage: ["bungo draft --story <id> [--dry-run]"],
				notes: [
					"Foreground; progress on stderr, the round on stdout. Safe to run again: finished steps are kept.",
					"fill and recheck run only with the fill module on and a gap in the brief.",
					"Refuses (exit 3) while the last round has no reaction, and at the round cap.",
					"--dry-run shows what would be assembled and how the fill agent would be started; starts nothing.",
					"Starts agents through hc 0.1.23 or later (`hc --version`; `hc update`). An older hc is not refused: each step warns and records it on the run."
				],
				skill: "draft"
			},
			{
				name: "rewrite",
				summary: "rewrite the accepted copy (or a variant) into a full script in another style, aligned to a named voice",
				usage: ["bungo rewrite --story <id> --style <word> [--align-to <person>] [--from <variant>] [--dry-run]", "bungo rewrite --story <id> --style <word> --from-rewrite <rewrite id> [--align-to <person>] [--dry-run]"],
				notes: [
					"Foreground; progress on stderr, the script and its alignment on stdout. Safe to run again: finished steps are kept.",
					"The style is a word for the target genre (screenplay, storyboard-script, narration-script): it is a parameter, never a fixed list.",
					"--align-to names the person whose writing voice the rewrite aligns to (a writer, a director, a performer). The alignment step checks the script reads in that voice first — concrete markers, with the exact span each rests on — then the goal, the facts, and the visuals second. With no voice skill for that person composed, the markers stay unconfirmed, never passed.",
					"The base is the accepted variant; --from names another variant of any round, and with no acceptance the latest round's v1. The base text is read from the round's own evidence, never from a file handed in now.",
					"--from-rewrite names a previous rewrite instead: the next rewrite starts from that script, and answers the person's open reaction to it. It refuses when no reaction to that rewrite is on record; record one first: bungo feel --story <id> --rewrite <rewrite id>. --from and --from-rewrite together are refused.",
					"The writer never reviews its own rewrite: the alignment step is the reviewer's role, in a run of its own. A rewrite is final only when a person says so; bungo records it on the ledger.",
					"--dry-run shows what would be assembled and how the first agent would be started; starts nothing.",
					"Starts agents through hc 0.1.23 or later (`hc --version`; `hc update`). An older hc is not refused: each step warns and records it on the run."
				],
				skill: "rewrite"
			},
			{
				name: "round",
				summary: "print the latest round again: reader card, what was fetched, gaps, variants, notes",
				usage: ["bungo round --story <id>"],
				notes: ["Reads the record only. --json carries the same keys as draft."],
				skill: "draft"
			},
			{
				name: "feel",
				summary: "how the round reads, in the person's words; then what the words come down to",
				usage: [
					`bungo feel --story <id> ${RELAY$1} --verbatim "<their words>" [--direction "<number, id or their words>"]`,
					`bungo feel --story <id> ${RELAY$1} --verbatim-file <path> [--direction ...]`,
					`bungo feel --story <id> ${RELAY$1} --verbatim "<their answer>" [--keep-text "<the entry's text>"]... [--edit-text "<the entry's text>=<their words>"]... [--add "<field>=<their words>"]... [--needs-source-quote]`,
					`bungo feel --story <id> ${RELAY$1} --verbatim "<their answer>" --no-entries`,
					`bungo feel --story <id> ${RELAY$1} --verbatim "<their answer>" --replayed-words mine|not-mine [--keep-text ...]`,
					`bungo feel --story <id> --run <run id> ${RELAY$1} --verbatim "<their answer>" [--keep-text ...]... [--edit-text ...]... [--add ...]... | --no-entries`,
					`bungo feel --story <id> --run <run id> --drop ${RELAY$1} --verbatim "<the words in which they said so>"`,
					`bungo feel --story <id> --rewrite <rewrite id> ${RELAY$1} --verbatim "<their words>" [--direction "<their words>"]`,
					"bungo feel --story <id>                 (the person, at a terminal)",
					"bungo feel --story <id> --replay <file> --replay-source \"<where>\"   (legacy: words nobody confirmed)"
				],
				notes: [
					"Relayed words are the person's exact words, never a summary; they count the same as typed words.",
					"The first form records the words. With an extractor routed it then prints numbered entries to read back.",
					"--rewrite records the person's reaction to a rewrite, not a round: the words are the direction for the next rewrite from that rewrite, and no extractor runs for them. It takes no entry-deciding flags and no --replay.",
					"The --keep-text/--edit-text/--add form records what the person decided; an entry that is not named is dropped.",
					"--keep-text and --edit-text name an entry by its text as it was read back, word for word (spacing may differ); a text that names no entry of the latest proposal, or two, is refused and the entries are listed again.",
					"--run <run id> decides the proposal of one held run of feel (shown by `no_entries_to_decide` and `bungo status --story <id>`), also after the piece is accepted; --drop sets it aside with no entry. Neither records a reaction or reopens the piece; kept entries count for later pieces.",
					"After new words are recorded, a project that routes a reframer of its own (feel.reframer or reframer; the extractor's route does not start it) has it propose 2 to 4 named terms for how the piece should feel, or say there is nothing to reframe. The words are on record first and are never changed. Terms are decided with bungo reframe before the next bungo draft; once the next round is written they are refused (no_open_reaction). --run, --drop and --replay start no reframer."
				],
				skill: "feel"
			},
			{
				name: "reframe",
				summary: "named terms from craft, rhetoric or visual design for how the person wants it to feel; they confirm each",
				usage: [
					"bungo reframe --story <id> [--from feel|goal|direction] [--material <name>]",
					`bungo reframe --story <id> [--from ...] ${RELAY$1} --verbatim "<their answer>" [--keep-text "<the term, as shown>"]... [--edit-text "<the term, as shown>=<their words for what it means>"]... [--add "<a bank term>=<the words of theirs it names>"]...`,
					`bungo reframe --story <id> [--from ...] ${RELAY$1} --verbatim "<their answer>" --no-terms`,
					"bungo reframe terms                      (the term bank; needs no project)"
				],
				notes: [
					"Reads the person's words from the record only: the reaction the next round answers (--from feel, the default while there is one; no_open_reaction once a later round is written or the piece is accepted), the goal (--from goal), or a note attached as material of kind direction (--from direction; --material names it when there are several). It works before the first round. A replay counts once the person confirmed it.",
					"Without a relay it has the reframer propose and prints the numbered terms, each with the person's words it names; at a terminal the person goes through them. A term outside the bank is marked NEW everywhere. Nothing to reframe is not kept: asked again, the reframer reads the words again.",
					"The relayed form records what the person decided: the person's exact words, never a summary. Each term is named by its text as shown, word for word (pick_mismatch, pick_ambiguous); a term not named is dropped, and nothing is kept by default. --add takes only a bank term the person named in their reply, with the span of their words it names, at most 4; with no term proposal waiting (none made, or nothing to reframe) --add alone adds the terms they named to those already kept for the same words.",
					"It never changes the person's words, the goal's effects or a technique pick. Kept terms go to the writer and the reviewer of later rounds, each next to its words; the reviewer notes answered, partly or not per variant.",
					"--verbatim-file <path> takes their words when they do not fit a flag.",
					"Route: feel.reframer, then reframer, then the extractor's (feel.extractor, extractor); with none it stops with no_route naming them. bungo picks no model."
				],
				skill: "reframe"
			},
			{
				name: "accept",
				summary: "the person takes one variant as the piece; publishes nothing",
				usage: [`bungo accept --story <id> --variant <id> ${RELAY$1} --verbatim "<their words>"`, "bungo accept --story <id> [--variant <id>]   (the person, at a terminal)"],
				notes: [
					"Relayed words are the person's exact words, never a summary. The variant is the one they named; it is not chosen for them.",
					"--verbatim-file <path> takes their words when they do not fit a flag.",
					"The accepted text is written to story-roadmap/stories/<id>/accepted/copy.md."
				],
				skill: "accept"
			}
		]
	},
	{
		title: "The staged path (optional modules, one stage at a time)",
		commands: [
			{
				name: "run",
				summary: "build the next role's work packet and hand it to hc",
				usage: ["bungo run <stage> --story <id> [--role <role>] [--with <axis>=<skill>]... [--dry-run]"],
				notes: ["Stages: topic, outline, copy, script, social, ready, published, learned.", "Returns once the agent is seen at work; exit 3 means in progress."]
			},
			{
				name: "collect",
				summary: "pick a run up again: check what the agent wrote, hold it if valid",
				usage: ["bungo collect --run <id> [--offline]", "bungo resume --run <id> [--offline]"],
				notes: []
			},
			{
				name: "resume",
				summary: "the same as collect",
				usage: ["bungo resume --run <id> [--offline]"],
				notes: []
			},
			{
				name: "adopt",
				summary: "write a held result to the ledger, if its gates hold now",
				usage: ["bungo adopt --run <id> --expect <revision>"],
				notes: []
			},
			{
				name: "approve",
				summary: "the person's decision for a gate of the staged path",
				usage: [
					`bungo approve --story <id> --gate <gate> ${RELAY$1} --verbatim "<their words>"`,
					`bungo approve --story <id> --gate <gate> ${RELAY$1} --verbatim-file <path>`,
					"bungo approve --story <id> --gate <gate>   (the person, at a terminal)"
				],
				notes: ["Relayed words are the person's exact words, never a summary. The approval is bound to the stage as it stands now."]
			}
		]
	}
];
const COMMANDS = COMMAND_GROUPS.flatMap((group) => group.commands);
function commandHelp(name) {
	return COMMANDS.find((command) => command.name === name);
}
const OPTIONS = [
	["--project <dir>", "project root (default: found from the current directory)"],
	["--json", "print one JSON document on stdout"],
	["-h, --help", "this map; after a command, its exact arguments"],
	["-V, --version", "version"]
];
const EXAMPLES = [
	"bungo next --story ep-12",
	"bungo draft --story ep-12",
	"bungo round --story ep-12 --json",
	"bungo feel --story ep-12 --relayed-from chat --verbatim \"<their exact words>\"",
	"bungo accept --story ep-12 --variant v2 --relayed-from chat --verbatim \"<their exact words>\""
];
function column(left, right, width = 30) {
	return `  ${left.padEnd(width)}${right}`;
}
/** The block every help text ends with: where an agent reads the rest. */
function agentBlock() {
	return [
		"For coding agents:",
		column("bungo --skill", "Read the bundled SKILL.md and discover project procedures"),
		column("bungo --skill <name>", `Read one procedure: ${PROCEDURES.map((doc) => doc.name).join(", ")}`),
		column("bungo --skill --ref <name>", `Read a reference: ${REFERENCES.map((doc) => doc.name).join(", ")}`)
	];
}
/** `bungo --help`: the command map. */
function renderHelp(version) {
	const lines = [
		`bungo ${version} — writes copy with agents: one command drafts a round, the person says how it reads`,
		"",
		"Usage: bungo <command> [options]",
		"       bungo <command> --help    exact arguments of one command",
		""
	];
	for (const group of COMMAND_GROUPS) {
		lines.push(`${group.title}:`);
		for (const command of group.commands) lines.push(column(command.name, command.summary, 12));
		lines.push("");
	}
	lines.push("Options:");
	for (const [flag, what] of OPTIONS) lines.push(column(flag, what, 18));
	lines.push("", "Examples:");
	for (const example of EXAMPLES) lines.push(`  ${example}`);
	lines.push("", "Exit codes: 0 ok · 1 a check failed · 2 bad arguments or settings · 3 waiting on a person, a run or evidence · 4 conflict", "", ...agentBlock(), "");
	return lines.join("\n");
}
/** `bungo <command> --help`: the exact arguments of one command. */
function renderCommandHelp(command) {
	const lines = [
		`bungo ${command.name} — ${command.summary}`,
		"",
		"Usage:"
	];
	for (const usage of command.usage) lines.push(`  ${usage}`);
	lines.push("", "Every form also takes --project <dir> and --json.");
	if (command.notes.length > 0) lines.push("", ...command.notes);
	const block = agentBlock();
	lines.push("", block[0], ...command.skill !== void 0 ? [column(`bungo --skill ${command.skill}`, "Read the procedure for this command")] : [], ...block.slice(1), "");
	return lines.join("\n");
}
// src/cli.ts
/**
* bungo CLI entry. Parses arguments, wires the real dependencies and prints
* one result: JSON on stdout with --json, otherwise plain lines. Progress and
* questions for the person go to stderr.
*/
/** Kept equal to the version in package.json; a test compares the two. */
const VERSION = "0.13.0";
/** `bungo --help`: the command map, for the agent that drives bungo. */
const HELP = renderHelp(VERSION);
/** Flags that take a value. A test holds the help and the skills to these. */
const VALUE_FLAGS = /* @__PURE__ */ new Set([
	"story",
	"run",
	"role",
	"with",
	"expect",
	"project",
	"stage",
	"gate",
	"skill-id",
	"sentence",
	"flag",
	"topic",
	"material",
	"kind",
	"genre",
	"genre-kind",
	"max-rounds",
	"variant",
	"brand",
	"series",
	"replay",
	"replay-source",
	"relayed-from",
	"verbatim",
	"verbatim-file",
	"direction",
	"keep-text",
	"edit-text",
	"add",
	"replayed-words",
	"audience",
	"desired-action",
	"takeaway",
	"channel",
	"language",
	"pick-text",
	"drop-text",
	"skip-text",
	"effect",
	"ref",
	"from",
	"from-rewrite",
	"rewrite",
	"style",
	"align-to"
]);
const BOOLEAN_FLAGS = /* @__PURE__ */ new Set([
	"json",
	"dry-run",
	"check",
	"offline",
	"help",
	"version",
	"skill",
	"no-entries",
	"pick-none",
	"supersede",
	"needs-source-quote",
	"drop",
	"no-terms"
]);
/**
* Flags that named an item of a proposal by number or id until 0.6.6. A
* relayed pick now names each item by its text (docs/design/bungo-design.md D-14); these are
* refused with the flag that takes the text, before anything is read.
*/
const RETIRED_FLAGS = {
	pick: "pick-text",
	keep: "keep-text",
	edit: "edit-text",
	drop: "drop-text"
};
const RELAY = [
	"relayed-from",
	"verbatim",
	"verbatim-file"
];
/**
* The flags each command takes, besides --project, --json and --help. A flag
* another command knows is still refused here: dropping it without a word
* would let `bungo feel --dry-run` record what the caller meant to only try.
* `setup` is keyed by its action. `--skill` after `setup` is "skill-id".
* A test holds the usage lines of the help to this table.
*/
const COMMAND_FLAGS = {
	init: [
		"story",
		"topic",
		"material",
		"kind",
		"brand",
		"genre",
		"genre-kind",
		"max-rounds"
	],
	story: [
		"story",
		"topic",
		"material",
		"kind",
		"brand",
		"series"
	],
	draft: ["story", "dry-run"],
	rewrite: [
		"story",
		"style",
		"align-to",
		"from",
		"from-rewrite",
		"dry-run"
	],
	round: ["story"],
	feel: [
		"story",
		"rewrite",
		"replay",
		"replay-source",
		...RELAY,
		"direction",
		"keep-text",
		"edit-text",
		"add",
		"no-entries",
		"needs-source-quote",
		"replayed-words",
		"run",
		"drop"
	],
	accept: [
		"story",
		"variant",
		...RELAY
	],
	next: ["story"],
	run: [
		"story",
		"role",
		"with",
		"dry-run"
	],
	status: ["story", "run"],
	collect: ["run", "offline"],
	resume: ["run", "offline"],
	adopt: ["run", "expect"],
	lock: ["check"],
	goal: [
		"story",
		"stage",
		"audience",
		"desired-action",
		"takeaway",
		"effect",
		...RELAY
	],
	approve: [
		"story",
		"gate",
		...RELAY
	],
	"setup status": ["skill-id"],
	"setup lint": ["skill-id"],
	"setup assist": [
		"skill-id",
		"story",
		"dry-run"
	],
	"setup goal": [
		"channel",
		"language",
		"audience",
		"desired-action",
		"takeaway",
		...RELAY
	],
	"setup voice": ["skill-id", ...RELAY],
	"setup keep": [
		"skill-id",
		"sentence",
		...RELAY
	],
	"setup choose": [
		"pick-text",
		"pick-none",
		...RELAY
	],
	"setup log": [
		"keep-text",
		"edit-text",
		"no-entries",
		...RELAY
	],
	"setup decide": [
		"flag",
		"supersede",
		...RELAY
	],
	"setup standard": [
		"pick-text",
		"pick-none",
		"keep-text",
		"drop-text",
		"edit-text",
		...RELAY
	],
	"setup principles": [
		"keep-text",
		"no-entries",
		...RELAY
	],
	"technique list": ["story", "effect"],
	"technique suggest": ["story", "effect"],
	"technique pick": [
		"story",
		"effect",
		"pick-text",
		"skip-text",
		"pick-none",
		...RELAY
	],
	reframe: [
		"story",
		"from",
		"material",
		"keep-text",
		"edit-text",
		"add",
		"no-terms",
		...RELAY
	],
	"reframe terms": []
};
/** Flags every command takes. */
const EVERY_COMMAND = /* @__PURE__ */ new Set([
	"project",
	"json",
	"help",
	"version"
]);
/** Refuse a flag the command does not take, before anything is read or written. */
function onlyOwnFlags(parsed, command) {
	const key = command === "setup" ? `setup ${parsed.positional[1] ?? "status"}` : command === "technique" ? `technique ${parsed.positional[1] ?? "list"}` : command === "reframe" && parsed.positional[1] === "terms" ? "reframe terms" : command;
	const own = COMMAND_FLAGS[key];
	if (own === void 0) return;
	for (const name of parsed.flags.keys()) {
		if (EVERY_COMMAND.has(name) || own.includes(name)) continue;
		if (RETIRED_FLAGS[name] !== void 0) throw retiredFlag(name, command);
		throw configError("unknown_option", `bungo ${key} does not take --${name === "skill-id" ? "skill" : name}. Nothing was read or recorded. See bungo ${command} --help.`);
	}
}
function retiredFlag(name, command) {
	return configError("pick_needs_text", `--${name} named an item by its number or id until 0.6.6. A relayed pick now names each item by its full text, word for word as the person was shown it: --${RETIRED_FLAGS[name] ?? ""} "<the item's text>". Nothing was read or recorded. See bungo ${command} --help.`);
}
/** The flags every command that takes a person's relayed words shares. */
function relayFlags(parsed) {
	const relayedFrom = one(parsed, "relayed-from");
	const verbatim = one(parsed, "verbatim");
	const verbatimFile = one(parsed, "verbatim-file");
	return {
		...relayedFrom !== void 0 ? { relayedFrom } : {},
		...verbatim !== void 0 ? { verbatim } : {},
		...verbatimFile !== void 0 ? { verbatimFile } : {}
	};
}
/** The answers of a goal, each the person's words as given in its own flag. */
function goalAnswers(parsed) {
	const audience = one(parsed, "audience");
	const desiredAction = one(parsed, "desired-action");
	const takeaway = one(parsed, "takeaway");
	return {
		...audience !== void 0 ? { audience } : {},
		...desiredAction !== void 0 ? { desired_action: desiredAction } : {},
		...takeaway !== void 0 ? { takeaway } : {}
	};
}
function parseArgs(argv) {
	const positional = [];
	const flags = /* @__PURE__ */ new Map();
	const push = (name, value) => {
		flags.set(name, [...flags.get(name) ?? [], value]);
	};
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "-h") push("help", "");
		else if (arg === "-V") push("version", "");
		else if (arg.startsWith("--")) {
			const eq = arg.indexOf("=");
			const typed = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
			const name = typed === "skills" ? "skill" : typed;
			if (BOOLEAN_FLAGS.has(name) && !(name === "skill" && positional[0] === "setup")) push(name, "");
			else if (VALUE_FLAGS.has(name) || name === "skill") {
				const value = eq === -1 ? argv[++i] : arg.slice(eq + 1);
				if (value === void 0) throw configError("missing_value", `--${name} needs a value.`);
				push(name === "skill" ? "skill-id" : name, value);
			} else if (RETIRED_FLAGS[name] !== void 0) throw retiredFlag(name, positional[0] ?? "");
			else throw configError("unknown_option", `Unknown option --${name}. See bungo --help.`);
		} else positional.push(arg);
	}
	return {
		positional,
		flags
	};
}
function one(parsed, name) {
	const values = parsed.flags.get(name);
	return values?.[values.length - 1];
}
function need(parsed, name) {
	const value = one(parsed, name);
	if (value === void 0) throw configError("missing_option", `--${name} is required. See bungo --help.`);
	return value;
}
/** Refuse words a command would otherwise drop without saying so. */
function noExtraWords(parsed, allowed, hint) {
	const extra = parsed.positional.slice(allowed);
	if (extra.length > 0) throw configError("extra_arguments", `Unexpected argument${extra.length > 1 ? "s" : ""} "${extra.join(" ")}": ${hint}. See bungo --help.`);
}
function realDeps() {
	return {
		cwd: process.cwd(),
		env: process.env,
		home: os.homedir(),
		now: () => /* @__PURE__ */ new Date(),
		randomHex: (length) => randomBytes(Math.ceil(length / 2)).toString("hex").slice(0, length),
		connectHc: (config) => Promise.resolve(new JsonRpcHcClient(connectHc(config))),
		human: ttyHuman(),
		sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
		progress: (line) => {
			process.stderr.write(`${line}\n`);
		}
	};
}
async function main(argv, deps, out, err) {
	let json = argv.includes("--json");
	try {
		const parsed = parseArgs(argv);
		json = parsed.flags.has("json");
		const command = parsed.positional[0];
		if (parsed.flags.has("version")) {
			out(VERSION);
			return 0;
		}
		if (parsed.flags.has("skill") || parsed.flags.has("ref")) {
			noExtraWords(parsed, 1, "--skill takes one name");
			const ref = one(parsed, "ref");
			const doc = ref !== void 0 ? reference(ref) : command !== void 0 ? procedure(command) : MAIN_SKILL;
			if (!doc) throw configError(ref !== void 0 ? "unknown_reference" : "unknown_procedure", ref !== void 0 ? `No reference "${ref}". References: ${REFERENCES.map((d) => d.name).join(", ")}. See bungo --skill.` : `No procedure "${command ?? ""}". Procedures: ${PROCEDURES.map((d) => d.name).join(", ")}. See bungo --skill.`);
			out(doc.text.trimEnd());
			return 0;
		}
		if (parsed.flags.has("help") || command === void 0) {
			if (command === void 0) {
				out(HELP);
				return 0;
			}
			const about = commandHelp(command);
			if (!about) throw configError("unknown_command", `Unknown command "${command}". Commands: ${COMMANDS.map((c) => c.name).join(", ")}. See bungo --help.`);
			out(renderCommandHelp(about));
			return 0;
		}
		onlyOwnFlags(parsed, command);
		const project = one(parsed, "project");
		let result;
		switch (command) {
			case "init": {
				noExtraWords(parsed, 1, "init takes options only; use --project <dir> for another folder");
				const story = one(parsed, "story");
				const topic = one(parsed, "topic");
				const kind = one(parsed, "kind");
				const brand = one(parsed, "brand");
				const genre = one(parsed, "genre");
				const genreKind = one(parsed, "genre-kind");
				const maxRounds = one(parsed, "max-rounds");
				if (maxRounds !== void 0 && !/^\d+$/.test(maxRounds)) throw configError("invalid_max_rounds", "--max-rounds takes a whole number.");
				result = await cmdInit(deps, project, {
					...story !== void 0 ? { story } : {},
					...topic !== void 0 ? { topic } : {},
					material: parsed.flags.get("material") ?? [],
					...kind !== void 0 ? { kind } : {},
					...brand !== void 0 ? { brand } : {},
					...genre !== void 0 ? { genre } : {},
					...genreKind !== void 0 ? { genreKind } : {},
					...maxRounds !== void 0 ? { maxRounds: Number(maxRounds) } : {}
				});
				break;
			}
			case "story": {
				const action = parsed.positional[1] ?? "show";
				const rest = parsed.positional.slice(2);
				const kind = one(parsed, "kind");
				const brand = action === "brand" ? need(parsed, "brand") : one(parsed, "brand");
				const series = one(parsed, "series");
				const flagTopic = one(parsed, "topic");
				if (action === "topic" && flagTopic !== void 0 && rest.length > 0) throw configError("extra_arguments", "Give the topic once: as --topic <text>, or as the words after the command. See bungo --help.");
				if (action !== "topic" && action !== "add-material" && action !== "remove-material") noExtraWords(parsed, 2, `story ${action} takes options only`);
				if (action === "remove-material") {
					const extra = [
						"material",
						"kind",
						"topic",
						"brand",
						"series"
					].filter((flag) => parsed.flags.has(flag));
					if (extra.length > 0) throw configError("unknown_option", `story remove-material takes --story <id> and the names or sha256 of the files to take out, nothing else (${extra.map((f) => `--${f}`).join(", ")} given). Nothing was changed.`);
				}
				const topic = flagTopic ?? (action === "topic" ? rest.join(" ") : void 0);
				result = cmdStory(deps, project, action, {
					story: need(parsed, "story"),
					...topic !== void 0 ? { topic } : {},
					material: [...parsed.flags.get("material") ?? [], ...action === "add-material" || action === "remove-material" ? rest : []],
					...kind !== void 0 ? { kind } : {},
					...brand !== void 0 ? { brand } : {},
					...series !== void 0 ? { series } : {}
				});
				break;
			}
			case "draft":
				noExtraWords(parsed, 1, "draft takes --story <id>");
				result = await cmdDraft(deps, project, need(parsed, "story"), { dryRun: parsed.flags.has("dry-run") });
				break;
			case "rewrite": {
				noExtraWords(parsed, 1, "rewrite takes --story <id> --style <word>");
				const from = one(parsed, "from");
				const fromRewrite = one(parsed, "from-rewrite");
				const alignTo = one(parsed, "align-to");
				result = await cmdRewrite(deps, project, need(parsed, "story"), need(parsed, "style"), {
					dryRun: parsed.flags.has("dry-run"),
					...from !== void 0 ? { from } : {},
					...fromRewrite !== void 0 ? { fromRewrite } : {},
					...alignTo !== void 0 ? { alignTo } : {}
				});
				break;
			}
			case "feel": {
				noExtraWords(parsed, 1, "feel takes --story <id>; your words are asked for at the terminal");
				const replay = one(parsed, "replay");
				const replaySource = one(parsed, "replay-source");
				const rewrite = one(parsed, "rewrite");
				const direction = one(parsed, "direction");
				const replayedWords = one(parsed, "replayed-words");
				const heldRun = one(parsed, "run");
				result = await cmdFeel(deps, project, need(parsed, "story"), {
					...rewrite !== void 0 ? { rewrite } : {},
					...replay !== void 0 ? { replay } : {},
					...replaySource !== void 0 ? { replaySource } : {},
					...relayFlags(parsed),
					...direction !== void 0 ? { direction } : {},
					...parsed.flags.has("keep-text") ? { keepText: parsed.flags.get("keep-text") ?? [] } : {},
					...parsed.flags.has("edit-text") ? { editText: parsed.flags.get("edit-text") ?? [] } : {},
					...parsed.flags.has("add") ? { add: parsed.flags.get("add") ?? [] } : {},
					...parsed.flags.has("no-entries") ? { noEntries: true } : {},
					...parsed.flags.has("needs-source-quote") ? { needsSourceQuote: true } : {},
					...replayedWords !== void 0 ? { replayedWords } : {},
					...heldRun !== void 0 ? { run: heldRun } : {},
					...parsed.flags.has("drop") ? { drop: true } : {}
				});
				break;
			}
			case "accept": {
				noExtraWords(parsed, 1, "accept takes --story <id> and --variant <id>");
				const variant = one(parsed, "variant");
				result = await cmdAccept(deps, project, need(parsed, "story"), {
					...variant !== void 0 ? { variant } : {},
					...relayFlags(parsed)
				});
				break;
			}
			case "next":
				result = cmdNext(deps, project, need(parsed, "story"));
				break;
			case "round":
				noExtraWords(parsed, 1, "round takes --story <id>");
				result = cmdRound(deps, project, need(parsed, "story"));
				break;
			case "run": {
				const stage = parsed.positional[1];
				if (stage === void 0) throw configError("missing_stage", "run needs a stage: bungo run <stage> --story <id>.");
				const role = one(parsed, "role");
				result = await cmdRun(deps, project, stage, need(parsed, "story"), {
					...role !== void 0 ? { role } : {},
					with: parsed.flags.get("with") ?? [],
					dryRun: parsed.flags.has("dry-run")
				});
				break;
			}
			case "status": {
				const story = one(parsed, "story");
				const run = one(parsed, "run");
				result = cmdStatus(deps, project, {
					...story !== void 0 ? { story } : {},
					...run !== void 0 ? { run } : {}
				});
				break;
			}
			case "collect":
			case "resume":
				result = await cmdCollect(deps, project, need(parsed, "run"), { offline: parsed.flags.has("offline") });
				break;
			case "adopt": {
				const expect = one(parsed, "expect");
				if (expect !== void 0 && !/^\d+$/.test(expect)) throw configError("invalid_expect", "--expect takes a revision number.");
				result = cmdAdopt(deps, project, need(parsed, "run"), expect === void 0 ? void 0 : Number(expect));
				break;
			}
			case "lock":
				result = cmdLock(deps, project, { check: parsed.flags.has("check") });
				break;
			case "goal":
				result = await cmdGoal(deps, project, need(parsed, "story"), one(parsed, "stage") ?? "copy", {
					...relayFlags(parsed),
					answers: goalAnswers(parsed),
					...parsed.flags.has("effect") ? { effects: parsed.flags.get("effect") ?? [] } : {}
				});
				break;
			case "technique": {
				noExtraWords(parsed, 2, "technique takes an action (list, suggest, pick) and options");
				const story = one(parsed, "story");
				const list = (name, key) => parsed.flags.has(name) ? { [key]: parsed.flags.get(name) ?? [] } : {};
				result = await cmdTechnique(deps, project, parsed.positional[1] ?? "list", {
					...story !== void 0 ? { story } : {},
					...list("effect", "effects"),
					...list("pick-text", "pickText"),
					...list("skip-text", "skipText"),
					...parsed.flags.has("pick-none") ? { pickNone: true } : {},
					...relayFlags(parsed)
				});
				break;
			}
			case "reframe": {
				noExtraWords(parsed, 2, "reframe takes --story <id>, or the action terms");
				const story = one(parsed, "story");
				const from = one(parsed, "from");
				const material = one(parsed, "material");
				const list = (name, key) => parsed.flags.has(name) ? { [key]: parsed.flags.get(name) ?? [] } : {};
				result = await cmdReframe(deps, project, parsed.positional[1], {
					...story !== void 0 ? { story } : {},
					...from !== void 0 ? { from } : {},
					...material !== void 0 ? { material } : {},
					...list("keep-text", "keepText"),
					...list("edit-text", "editText"),
					...list("add", "add"),
					...parsed.flags.has("no-terms") ? { noTerms: true } : {},
					...relayFlags(parsed)
				});
				break;
			}
			case "approve":
				noExtraWords(parsed, 1, "approve takes --story <id> and --gate <gate>");
				result = await cmdApprove(deps, project, need(parsed, "story"), need(parsed, "gate"), relayFlags(parsed));
				break;
			case "setup": {
				const skill = one(parsed, "skill-id");
				const sentence = one(parsed, "sentence");
				const flag = one(parsed, "flag");
				const task = parsed.positional[2];
				const story = one(parsed, "story");
				const channel = one(parsed, "channel");
				const language = one(parsed, "language");
				const answers = goalAnswers(parsed);
				const list = (name, key) => parsed.flags.has(name) ? { [key]: parsed.flags.get(name) ?? [] } : {};
				result = await cmdSetup(deps, project, parsed.positional[1] ?? "status", {
					...story !== void 0 ? { story } : {},
					...skill !== void 0 ? { skill } : {},
					...sentence !== void 0 ? { sentence } : {},
					...flag !== void 0 ? { flag } : {},
					...parsed.flags.has("supersede") ? { supersede: true } : {},
					...task !== void 0 ? { task } : {},
					...channel !== void 0 ? { channel } : {},
					...language !== void 0 ? { language } : {},
					...Object.keys(answers).length > 0 ? { answers } : {},
					...list("pick-text", "pickText"),
					...list("drop-text", "dropText"),
					...list("keep-text", "keepText"),
					...list("edit-text", "editText"),
					...parsed.flags.has("pick-none") ? { pickNone: true } : {},
					...parsed.flags.has("no-entries") ? { noEntries: true } : {},
					...relayFlags(parsed),
					dryRun: parsed.flags.has("dry-run")
				});
				break;
			}
			default: throw configError("unknown_command", `Unknown command "${command}". See bungo --help.`);
		}
		if (json) out(JSON.stringify({
			ok: result.exit === 0,
			exit: result.exit,
			...result.data
		}, null, 2));
		else for (const line of result.text) out(line);
		return result.exit;
	} catch (error) {
		if (error instanceof BungoError) {
			if (json) out(JSON.stringify({
				ok: false,
				exit: error.exit,
				error: {
					code: error.code,
					message: error.message,
					details: error.details ?? null
				}
			}, null, 2));
			else err(`bungo: ${error.message}`);
			return error.exit;
		}
		throw error;
	}
}
/**
* A reader that stops early (`bungo ... | head`) closes the pipe while bungo
* is still printing. That is not an error. When the result on stdout has no
* reader any more, there is nothing left to do: stop quietly. When only the
* progress on stderr lost its reader, the work goes on without it, so a round
* that is being written is never cut short by a pager.
*/
function quietOnClosedPipe(stream, whenClosed) {
	stream.on("error", (error) => {
		if (error.code !== "EPIPE") throw error;
		whenClosed();
	});
}
const entry = process.argv[1] ?? "";
if (/(?:^|[\\/])(?:cli\.(?:mjs|js|ts)|bungo)$/.test(entry)) {
	quietOnClosedPipe(process.stdout, () => process.exit(0));
	quietOnClosedPipe(process.stderr, () => void 0);
	main(process.argv.slice(2), realDeps(), (line) => process.stdout.write(`${line}\n`), (line) => process.stderr.write(`${line}\n`)).then((code) => {
		process.exitCode = code;
	}, (error) => {
		process.stderr.write(`bungo: unexpected error: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
		process.exitCode = 2;
	});
}
export { BOOLEAN_FLAGS, COMMAND_FLAGS, HELP, VALUE_FLAGS, VERSION, main, realDeps };
