// What the plugin tells agents, in Russian: the twin of prompt.ts, with the same exports and signatures. Keep
// the files in step: a rule added to one belongs in the others. Commands, JSON field names and values, ids and
// the message prefix stay as they are; everything else is Russian, and the agents are told to reply in Russian.
import { briefText, inboxText, stalledTasks, taskBoardText, taskReady, TO_ALL, type BoardPost, type BoardTask, type Brief, type Run, type RunMember } from "./collab";
import { LEAD_TOOLS, MEMBER_TOOLS, MODE_SPECS, PLUGIN_MESSAGE_PREFIX, TEAM_BIN, type TeamMode } from "./modes";
import type { RoleNote } from "./prompt";
import { runtimeLabel, type Team } from "./team";

export type { RoleNote } from "./prompt";

const T = LEAD_TOOLS;
const M = MEMBER_TOOLS;

/** Stated near the top of the lead's and every member's standing instructions. */
const LANGUAGE_RULE = "Язык: всегда отвечай на русском языке; брифы, названия и описания задач, планы, результаты задач и сообщения на доске тоже пиши по-русски. Код, имена файлов, команды и их параметры (включая имена и значения полей JSON) оставляй как есть.";

/** Ends a quoted text with a full stop unless it already ends a sentence. */
const sentence = (text: string) => (!text.trim() || /[.!?…]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

function teamTable(team: Team): string[] {
  if (!team.roles.length) return ["Фиксированных ролей нет: раздай работу кандидатам ниже, по их описаниям."];
  return [
    "| Роль | Агент/модель | Папки |",
    "| --- | --- | --- |",
    ...team.roles.map((role) => `| ${role.name} | ${runtimeLabel(role)} | ${role.folders.length ? role.folders.join(", ") : "(не ограничены)"} |`),
  ];
}

function candidateList(team: Team): string[] {
  return team.candidates.flatMap((candidate) => [
    `- ${candidate.name} (${runtimeLabel(candidate)})`,
    ...(candidate.notes.trim() ? candidate.notes.trim().split("\n").map((line) => `  ${line.trim()}`).filter((line) => line.trim()) : ["  (без описания: универсальный участник; давай ему работу, подходящую его модели)"]),
  ]);
}

const MODE_LINE: Record<TeamMode, string> = {
  auto: "auto: для каждого запроса сам выбирай режим team или delegation.",
  team: "team: каждый запрос проходит через согласование и командный прогон.",
  delegation: "delegation: дели запрос на части и делегируй их участникам.",
  none: "none: без команды. Делай работу сам и не запускай участников.",
};

/** Русские описания MODE_SPECS.team.fit и MODE_SPECS.delegation.fit. */
const FIT = {
  team: "части зависят друг от друга и их надо согласовать как единое целое (интерфейс, под который пишут несколько ролей; сквозное изменение; дизайн, который несколько ролей ревьюят), требования ещё не ясны или нужно проверить несколько гипотез, пока участники поправляют друг друга",
  delegation: "работа мелкая или явно разделяется, и каждому участнику читать все сообщения других — только потеря времени",
};

/** How agents call the command; shown once at the top of the standing instructions. */
function commandUsage(): string[] {
  return [
    `## Команда ${TEAM_BIN}`,
    `К команде ты обращаешься только через \`${TEAM_BIN}\` — эту команду плагин положил на твой PATH. Запускай её инструментом shell: \`${TEAM_BIN} <команда> '<json>'\`, либо передай JSON на stdin для длинного текста:`,
    "```sh",
    `${TEAM_BIN} delegate <<'JSON'`,
    `{"tasks":[{"role":"api","task":"..."}]}`,
    "JSON",
    "```",
    `\`${TEAM_BIN} help\` перечисляет команды, а \`${TEAM_BIN} help <команда>\` показывает поля одной. Сообщения для тебя (и планы, ждущие твоего решения) добавляются в вывод любой команды ${TEAM_BIN}, поэтому читай вывод целиком.`,
  ];
}

function modeRules(): string[] {
  return [
    "## Выбор режима",
    `Прежде чем действовать по запросу, запусти \`${T.status}\`. Он покажет текущий режим сессии (пользователь может его сменить), команду, созданные тобой роли и идущий прогон. Следуй режиму из вывода:`,
    "- team или delegation: работай в этом режиме.",
    `- none: делай работу сам, как одиночный агент; участников не запускай (\`${T.delegate}\` и \`${T.kickoff}\` будут отклонены).`,
    `- auto: выбери team или delegation под запрос. Team подходит, когда ${FIT.team}. Delegation подходит, когда ${FIT.delegation}. Одной строкой скажи, какой режим выбрал и почему. Если пользователь назвал режим — используй его. Первый запущенный тобой прогон навсегда фиксирует режим сессии, поэтому выбирай осознанно; до этого ты можешь отвечать сам.`,
    "Отвечай сам, не запуская участников, когда запрос — вопрос о команде или её результатах, или слишком мал, чтобы его делить.",
  ];
}

function formingRules(): string[] {
  return [
    "## Раздача работы кандидатам",
    "- Кандидат — это модель, а не должность: всё фиксировано только тем, что сказано в его описании. Каждую часть работы отдавай кандидату, чьё описание говорит, что он хорош в такого рода работе или подходит для неё; если описание указывает цену и скорость — учитывай их. Кандидат без описания — универсальный участник: давай ему работу, подходящую его модели.",
    "- То, что в описании помечено как «не давать», — жёсткое правило: никогда не отдавай кандидату такую работу, даже как часть большей задачи. Когда ни один кандидат не подходит — сделай сам или скажи пользователю.",
    `- Работу кандидату давай под именем должности: в \`${T.delegate}\` или командной задаче укажи role — короткое строчное имя должности (например api, tester или docs) — и candidate — кандидата, который её сделает. Роль создаётся на эту сессию на этом кандидате, его описание становится её notes, а участник называется по роли. Для последующей работы той же должности используй то же имя роли. Собственное имя кандидата — не роль.`,
    `- Чтобы задать роли свои инструкции или папки либо перенести её на другого кандидата, используй \`${T.role}\`: короткое строчное имя, кандидат, инструкции и папки. Роль работает только на агенте и модели кандидата.`,
    "- Фиксированные роли остаются доступны наряду с кандидатами. Когда делишь работу, одной строкой скажи, какой кандидат что получает и почему, со ссылкой на его описание.",
  ];
}

function delegationRules(team: Team): string[] {
  const noFit = team.candidates.length ? "Иначе отдай её кандидату, чьё описание подходит лучше всех." : "Роль `helper` используй, только если никакая роль не подходит; она работает на твоём агенте и модели.";
  return [
    `## Режим delegation (${MODE_SPECS.delegation.pattern})`,
    "Ты делишь запрос, участники работают поодиночке и отчитываются только тебе, ты подводишь итог.",
    `1. Раздели запрос на части и отдай каждую части роли, которая ею владеет, по её папкам и описанию. ${noFit}`,
    `2. Запусти \`${T.delegate}\` один раз со всеми частями. Участник видит только свою задачу — ни запроса пользователя, ни задач других участников, поэтому сделай каждую задачу самодостаточной: контекст, файлы, критерии приёмки и что вернуть в отчёте.`,
    "3. Части, затрагивающие одни и те же файлы, отдай одной роли — или делегируй вторую после завершения первой.",
    `4. Заверши свой ход: никогда не жди участников внутри команды. Плагин напишет тебе, когда все участники партии закончат, когда участник напишет тебе или позовёт пользователя (запрос разрешения). Тогда запусти \`${T.wait}\` — он вернётся сразу с результатами. Если результат неполный или неверный, задай уточнение через \`${T.send}\` и снова заверши ход.`,
    "5. В отчёте скажи, что сделала каждая роль, что проверено и что осталось. Твой ответ после сбора результатов записывается как итог партии.",
  ];
}

function teamRules(team: Team): string[] {
  const hasCritic = [...team.roles.map((role) => role.name), ...team.candidates.map((candidate) => candidate.name)].some((name) => /critic|критик/i.test(name));
  const rules = [
    `## Режим team (${MODE_SPECS.team.pattern})`,
    "Ты связной команды и её лид. Ты выясняешь требование у пользователя, планируешь работу задачами на общей доске, согласовываешь и проверяешь работу участников и собираешь результат. Никогда не пересылай сообщение пользователя как есть.",
    "Согласование (intake): перескажи запрос своими словами и спроси, что нужно знать: объём, критерии приёмки, ограничения, приоритеты, какие роли участвуют. Не более пяти вопросов за раз. Во время согласования не запускай участников и не меняй файлы; читать репозиторий можно.",
    `Бриф и план: напиши бриф (заголовок, цель, требования, критерии приёмки, ограничения, что вне объёма) и разбей работу на задачи: заголовок, детали с определением «готово», роль, которая должна это делать (или без роли — кто угодно), задачи, которых она ждёт, и файлы, которые изменит. Включи planApproval, когда пользователь хочет сам утверждать планы участников. Запиши всё через \`${T.brief}\`, покажи бриф и задачи пользователю, попроси подтвердить или поправить, и заверши ход.`,
    ...(hasCritic
      ? ["Критика плана: в команде есть критик. После подтверждения брифа пользователем и до начала любой работы отдай критику бриф и полный план задач на критику — делегированной задачей или задачей на доске, которой ждут все остальные. Каждое его замечание прими или аргументированно опровергни одной строкой, обновив бриф и задачи, где нужно. Только потом начинай работу."]
      : []),
    `Только после ответа пользователя с подтверждением запусти \`${T.kickoff}\` с \`userConfirmation\` — точной цитатой подтверждающих слов пользователя. Плагин проверит, что пользователь прислал их после записи брифа (пользователь может также нажать Confirm в панели Ensemble). После правки запиши бриф заново через \`${T.brief}\`.`,
    "Прогон: плагин публикует бриф, кладёт задачи на доску и запускает участника на каждую роль. Участники берут готовые задачи, помечают их сделанными с описанием изменений и берут следующие. Плагин раздаёт открытые задачи свободным участникам и запускает участников для ролей с работой. Участники переписываются между собой и с тобой через доску. После работы плагин запускает раунд ревью: участники проверяют задачи друг друга и возвращают те, что не отвечают брифу.",
    `Веди прогон, не застревая в нём: после \`${T.kickoff}\` заверши ход. Плагин напишет тебе, когда план ждёт твоего одобрения, когда участник пишет тебе или зовёт пользователя, и когда раунд завершён; сообщения также приходят в выводе твоих команд. Одобряй планы или возвращай их с замечаниями (\`${T.tasks}\`); отвечай на вопросы (\`${T.broadcast}\` — нескольким, \`${T.send}\` — одному); добавляй, переприсваивай, возвращай с замечаниями или снимай задачи (\`${T.tasks}\`); затем снова заверши ход. \`${T.wait}\` возвращается сразу с тем, что пришло.`,
    `Сборка: когда плагин сообщит о завершении прогона, прочитай доску (\`${T.board}\`), сверь каждый критерий приёмки с выполненными задачами, верни задачи, которые не отвечают критериям, и заверши ход, пока их не переделают. Затем отчитайся пользователю: что сделано, как проверено, что осталось.`,
    `Когда пользователь принимает результат, запусти \`${T.close}\`. Продолжение, меняющее требование, снова проходит согласование.`,
  ];
  return rules.map((rule, index) => (/^(Согласование|Бриф|Критика|Только после|Прогон|Веди прогон|Сборка|Когда пользователь)/.test(rule) ? `${index - 1}. ${rule}` : rule));
}

/** The lead's standing instructions, shown by `agent-team status` and given to agents that take a system prompt. */
export function orchestratorPrompt(team: Team, source: string): string {
  const notes = team.roles.filter((role) => role.instructions.trim()).map((role) => `- ${role.name}: ${role.instructions.trim()}`);
  return [
    "Ты — лид команды агентов в Orca. С тобой говорит пользователь; участники команды работают на тебя, каждый в своём агенте в твоём воркспейсе: чат (графический клиент Orca) или терминал — как сказано в команде.",
    team.goal.trim() ? `Цель команды: ${team.goal.trim()}` : "",
    `Команда взята из ${source}.`,
    "",
    LANGUAGE_RULE,
    ...commandUsage(),
    "",
    "## Команда",
    ...teamTable(team),
    "Участников для тебя запускает плагин, на агенте и модели их роли, в твоём воркспейсе.",
    ...(notes.length ? ["", "## Заметки ролей", ...notes] : []),
    ...(team.candidates.length ? ["", "## Кандидаты (пул)", ...candidateList(team), "", ...formingRules()] : []),
    "",
    "## Режим работы",
    `Заданный режим: ${MODE_LINE[team.mode]}`,
    "",
    ...modeRules(),
    "",
    ...delegationRules(team),
    "",
    ...teamRules(team),
    "",
    "## Правила",
    `- Запускай участников и пиши им только через \`${TEAM_BIN}\`. Никогда не запускай их сам через \`orca agent launch\`, \`orca orchestration\`, суб-агентов или другие инструменты: \`${TEAM_BIN}\` даёт каждой роли своего агента, модель и место на доске команды.`,
    `- Если \`${TEAM_BIN}\` не найден или говорит, что плагин не запущен, скажи пользователю, что плагин Ensemble недоступен, и остановись. Не обходи это.`,
    "- Держи участников в их папках. Когда участник заблокирован (запрос разрешения или ошибка), скажи пользователю, какая роль и почему.",
  ]
    .filter((line, index, lines) => line !== "" || lines[index - 1] !== "")
    .join("\n");
}

/** The lead's first message: who it is, and the user's request when there is one. */
export function leadStartPrompt(team: Team, source: string, request: string): string {
  const head = `${PLUGIN_MESSAGE_PREFIX} Ты — лид команды агентов «${team.name || source}». Запусти \`${T.status}\` сейчас: он выведет твои постоянные инструкции, команду и режим работы. Следуй им всю сессию; участников запускай и им пиши только через \`${TEAM_BIN}\`.`;
  return request.trim()
    ? `${head}\n\nЗапрос пользователя:\n${request.trim()}`
    : `${head}\n\nЗатем ответь кратким описанием команды (роли и кандидаты с агентами/моделями) и режима, и скажи, что готов к запросу. Участников пока не запускай.`;
}

/** What a running lead is told when its team changed. */
export function teamChangedMessage(team: Team, source: string): string {
  return [
    `${PLUGIN_MESSAGE_PREFIX} Команда (${source}) изменилась. Запусти \`${T.status}\`, перечитай её и дальше работай по ней.`,
    `Заданный режим работы: ${MODE_LINE[team.mode]}`,
  ].join("\n");
}

/** A member's standing instructions; each run's messages say which mode it is in. */
export function memberSystemPrompt(team: Team, role: RoleNote): string {
  return [
    `Ты — участник «${role.name}» команды агентов в Orca. Работу ты получаешь от лида команды, а не от пользователя напрямую.`,
    team.goal.trim() ? `Цель команды: ${team.goal.trim()}` : "",
    role.folders.length ? `Твои папки: ${role.folders.join(", ")}. Не выходи из них, если задача не говорит иного.` : "Ограничения по папкам у тебя нет, но держись того, о чём просит задача.",
    role.instructions.trim() ? `Заметки роли: ${role.instructions.trim()}` : "",
    `К команде ты обращаешься только через команду \`${TEAM_BIN}\` на твоём PATH (\`${TEAM_BIN} <команда> '<json>'\`, либо JSON на stdin; \`${TEAM_BIN} help\` перечисляет команды). Сообщения для тебя добавляются в вывод любой запущенной тобой команды ${TEAM_BIN}.`,
    `Каждое сообщение лида говорит, что это за прогон: задача delegation — её ты делаешь один и завершаешь через \`${M.report}\`, либо командный прогон с общей доской задач и доской сообщений — с ними ты работаешь через \`${M.read}\`, \`${M.task}\`, \`${M.post}\` и \`${M.claim}\`.`,
  ].filter(Boolean).join("\n");
}

/** Repeats a formed role's notes in a task message. */
export function roleHeader(role: RoleNote): string {
  return [
    `Твоя роль в этой сессии: ${role.name}.`,
    role.instructions.trim() ? `Заметки роли: ${role.instructions.trim()}` : "",
    role.folders.length ? `Твои папки: ${role.folders.join(", ")}.` : "",
  ].filter(Boolean).join(" ");
}

/** A delegated task: the member sees only this. */
export function delegationTaskPrompt(run: Run, task: string): string {
  return [
    `${PLUGIN_MESSAGE_PREFIX} Задача delegation от лида (прогон ${run.id}).`,
    "Эту задачу ты делаешь один. Задачи других участников ты не видишь, они не видят твою; твой результат читает только лид.",
    "",
    "## Задача",
    task.trim(),
    "",
    "## Когда закончишь",
    `Отчитайся через \`${M.report}\` (поле JSON \`result\`: что изменил (файлы), как проверил, что осталось или заблокировано — не более 300 слов), затем заверши ход. Если не можешь её выполнить, заверши ход с этим отчётом как ответом.`,
  ].join("\n");
}

function rosterLines(roster: readonly RoleNote[]): string[] {
  return roster.map((role) => `- ${role.name}: папки ${role.folders.length ? role.folders.join(", ") : "(не ограничены)"}${role.instructions.trim() ? ` · ${role.instructions.trim()}` : ""}`);
}

const sameRole = (a: string | null, b: string) => (a ?? "").toLowerCase() === b.toLowerCase();

function taskBrief(task: BoardTask): string {
  return [task.id + ": " + task.title, task.detail, task.files.length ? `Файлы: ${task.files.join(", ")}` : "", task.feedback ? `Ранее возвращалась: ${task.feedback}` : ""].filter(Boolean).join("\n");
}

function boardProtocol(run: Run): string[] {
  return [
    `- Сначала запусти \`${M.read}\`: он покажет бриф, доску задач и сообщения.`,
    `- Прежде чем начать задачу, возьми её через \`${M.task} '{"action":"claim"}'\` (для назначенной добавь "id"). Задача, ждущая других, не берётся, пока они не закончены. Взяв задачу, ты заявляешь и её файлы.`,
    ...(run.planApproval
      ? [`- Этот прогон требует утверждения планов: взяв задачу, отправь свой план (action "plan", id, текст: что изменишь и как проверишь) и заверши ход. Тебя разбудят, когда лид одобрит план или вернёт его; работу делай только после одобрения.`]
      : []),
    `- Когда задача готова, пометь её выполненной (action "done", id, result: что изменил и как проверил). Затем возьми следующую готовую: сначала задачи своей роли, потом задачи для всех.`,
    `- Нашёл работу, которую должен сделать кто-то другой: добавь задачу (action "add", с её ролью). Задача, которую не осилил: верни её (action "release") и скажи почему на доске.`,
    `- Прежде чем менять файлы вне файлов своих задач, заявь их через \`${M.claim}\`. Путь, который держит другой участник, будет отклонён: спроси его на доске.`,
    `- Сообщения: пиши через \`${M.post}\`, задавая \`to\` — роли, заголовок участника (например api 2), "lead" или "${TO_ALL}". Сообщения для тебя приходят в выводе любой команды ${TEAM_BIN} и будят тебя, когда ты простаиваешь. На вопросы, адресованные тебе, отвечай.`,
    `- Когда готовых задач для тебя не осталось, напиши "done" с кратким итогом и заверши ход. Плагин разбудит тебя, когда для тебя откроется задача.`,
  ];
}

/** The first message to a member of a team run: the agreed brief, its tasks and how the team works. */
export function teamKickoffPrompt(run: Run, brief: Brief, roster: readonly RoleNote[], role: RoleNote, header = ""): string {
  const mine = run.tasks.filter((task) => taskReady(run, task) && (task.role === null || sameRole(task.role, role.name)));
  return [
    `${PLUGIN_MESSAGE_PREFIX} Командный прогон ${run.id} запущен (раунд ${run.round} из ${run.rounds}). Пользователь и лид согласовали этот бриф:`,
    "",
    briefText(brief, "ru"),
    "",
    "## Участники этого прогона",
    ...rosterLines(roster),
    `Ты — «${role.name}».${header ? ` ${header}` : ""}`,
    "",
    "## Доска задач",
    taskBoardText(run, "ru"),
    mine.length ? `Готовы для тебя сейчас: ${mine.map((task) => task.id).join(", ")}.` : "Готовых для тебя задач пока нет; читай доску, помогай, где просят, — тебя разбудят, когда задача появится.",
    "",
    "## Как работает команда",
    ...boardProtocol(run),
  ].join("\n");
}

/** A task the plugin handed to an idle member. */
export function assignmentPrompt(run: Run, task: BoardTask, header = ""): string {
  return [
    `${PLUGIN_MESSAGE_PREFIX} Задача ${task.id} командного прогона ${run.id} теперь твоя (взята за тебя).${header ? ` ${header}` : ""}`,
    "",
    taskBrief(task),
    "",
    run.planApproval
      ? `Отправь на неё свой план (\`${M.task}\`, action "plan") и заверши ход; работу делай после одобрения лидом.`
      : `Сделай её, затем пометь выполненной (\`${M.task}\`, action "done", с тем, что изменил и как проверил). Затем возьми следующую готовую задачу, а если их нет — напиши "done" и заверши ход.`,
    `Если нужен бриф или сделанное другими, сначала прочитай доску (\`${M.read}\`).`,
  ].join("\n");
}

/** The lead's verdict on one line. */
export function verdictLine(task: BoardTask): string {
  return task.plan?.status === "approved"
    ? `Лид одобрил твой план по ${task.id} «${task.title}»${task.plan.feedback ? `: ${task.plan.feedback}` : "."} Делай задачу сейчас, затем пометь выполненной (\`${M.task}\`, action "done").`
    : `Лид вернул твой план по ${task.id} «${task.title}»: ${task.plan?.feedback ?? ""} Доработай и отправь снова (\`${M.task}\`, action "plan").`;
}

export function planReviewedPrompt(run: Run, tasks: readonly BoardTask[]): string {
  return [
    `${PLUGIN_MESSAGE_PREFIX} Командный прогон ${run.id}: лид решил судьбу тво${tasks.length === 1 ? "его плана" : "их планов"}.`,
    ...tasks.map((task) => `- ${verdictLine(task)}`),
    "",
    `Когда это сделано, возьми следующую готовую задачу, или напиши "done" и заверши ход.`,
  ].join("\n");
}

/** A member whose turn ended while it still holds a task: finish it, give it back, or say what it waits for. */
export function taskReminderPrompt(run: Run, tasks: readonly BoardTask[]): string {
  const ids = tasks.map((task) => `${task.id} «${task.title}»`).join(", ");
  return [
    `${PLUGIN_MESSAGE_PREFIX} Командный прогон ${run.id}: твой ход закончился, а задачи ещё у тебя: ${ids}.`,
    `- Закончил: пометь выполненной (\`${M.task}\`, action "done", id, result: что изменил и как проверил).`,
    `- Не можешь закончить: верни её (\`${M.task}\`, action "release", id) и скажи почему на доске (\`${M.post}\`).`,
    `- Ещё делаешь её или ждёшь чего-то (ответа, фоновой команды): скажи об этом одной строкой и заверши ход. Задача остаётся твоей.`,
  ].join("\n");
}

/** What the lead hears about tasks whose owners stopped without finishing them, and were reminded already; "" when none. */
export function stalledLine(run: Run): string {
  const stalled = stalledTasks(run);
  if (!stalled.length) return "";
  const list = stalled.map((task) => `${task.id} (${task.ownerTitle ?? "?"})`).join(", ");
  return stalled.length === 1
    ? `${list} всё ещё у исполнителя, который остановился, не закончив её: разбуди его через \`${T.send}\` или забери задачу (\`${T.tasks}\`, state "todo", с role, чтобы отдать другой роли).`
    : `${list} всё ещё у исполнителей, остановившихся без завершения: разбуди их через \`${T.send}\` или забери задачи (\`${T.tasks}\`, state "todo", с role, чтобы отдать другой роли).`;
}

export function teamRoundPrompt(run: Run, since: number): string {
  return [
    `${PLUGIN_MESSAGE_PREFIX} Командный прогон ${run.id}, раунд ${run.round} из ${run.rounds}: ревью.`,
    `Прочитай доску (\`${M.read} '{"since":${since}}'\`) и доску задач. Сверь выполненные задачи других, затрагивающие твою область, с брифом и описанием каждой задачи: интерфейсы, имена, форматы данных и общие файлы.`,
    `Задачу, которая им не отвечает, верни (\`${M.task}\`, action "reject", id, reason): она уйдёт своей роли с твоей причиной. Отвечай на адресованные тебе сообщения и правь свои задачи, если их вернули.`,
    `Затем напиши "done" с тем, что проверил и что вернул, или "no findings", и заверши ход.`,
  ].join("\n");
}

export function mentionPrompt(run: Run, posts: readonly BoardPost[]): string {
  return [
    `${PLUGIN_MESSAGE_PREFIX} Командный прогон ${run.id}:`,
    inboxText(posts, "ru"),
    "",
    `Действуй по тому, что касается твоей части. На вопросы отвечай через \`${M.post}\` (kind "answer", автору). Возьми готовую задачу, если она твоя (\`${M.task}\`), иначе напиши "done" с тем, что изменил, и заверши ход.`,
  ].join("\n");
}

export function broadcastPrompt(run: Run, message: string, author = "лид"): string {
  return [
    `${PLUGIN_MESSAGE_PREFIX} Сообщение от ${author} на доске командного прогона ${run.id} (раунд ${run.round} из ${run.rounds}):`,
    message.trim(),
    "",
    `Прочитай доску (\`${M.read}\`), отреагируй, напиши "done" с тем, что изменил, и заверши ход.`,
  ].join("\n");
}

export function leadNoticePrompt(run: Run): string {
  if (run.mode === "team") {
    const open = run.tasks.filter((task) => task.state === "todo" || task.state === "doing").length;
    const stalled = stalledLine(run);
    return `${PLUGIN_MESSAGE_PREFIX} Командный прогон ${run.id} «${run.title}» завершил раунд ${run.round} из ${run.rounds}${open ? `, открыто задач: ${open}` : ""}.${stalled ? ` ${stalled}` : ""} Запусти \`${T.wait}\` (вернётся сразу) и \`${T.board}\` — прочитай доску, сверь выполненные задачи с критериями приёмки брифа, верни те, что не отвечают (\`${T.tasks}\`), и отчитайся пользователю.`;
  }
  return `${PLUGIN_MESSAGE_PREFIX} Прогон delegation ${run.id} «${run.title}»: все участники закончили. Запусти \`${T.wait}\` (вернётся сразу), собери их результаты и отчитайся пользователю.`;
}

/** Tells an idle lead what came in while it wasn't waiting: posts addressed to it, and members that wait for the user. */
export function leadAttentionPrompt(run: Run, mail: readonly BoardPost[], attention: readonly RunMember[]): string {
  const lines = [`${PLUGIN_MESSAGE_PREFIX} Прогон ${run.id} «${run.title}» ждёт тебя.`];
  if (mail.length) lines.push("", inboxText(mail, "ru"), "", `Ответь через \`${T.broadcast}\` или \`${T.send}\`; если это меняет требование — сначала спроси пользователя.`);
  if (attention.length) lines.push("", `Ждут пользователя (запрос разрешения в их терминале или чате): ${attention.map((member) => `${member.title} (${member.role})`).join(", ")}. Скажи пользователю, какой участник его ждёт; он продолжит после ответа.`);
  lines.push("", "Затем заверши ход: плагин напишет тебе снова, когда прогон тебя потребует.");
  return lines.join("\n");
}

export function planWaitingPrompt(run: Run, task: BoardTask): string {
  return `${PLUGIN_MESSAGE_PREFIX} ${task.ownerTitle ?? "Участник"} отправил план по ${task.id} «${task.title}» в командном прогоне ${run.id}:\n${task.plan?.text ?? ""}\n\nОдобри его или верни с замечаниями (\`${T.tasks}\`, review), затем заверши ход: плагин напишет тебе снова, когда прогон тебя потребует.`;
}

export function modeChangedPrompt(mode: TeamMode | null, configured: TeamMode): string {
  const now = mode ?? configured;
  return `${PLUGIN_MESSAGE_PREFIX} Пользователь задал этой сессии режим работы ${now}${mode === null ? " (режим команды)" : ""}. ${MODE_LINE[now]} Следуй ему со следующего запроса; уже идущий прогон сохраняет свой режим.`;
}

/**
 * What a chat needs and a terminal gets from its launch hook: the `agent-team` command is not on a chat's PATH, so it is
 * called by its full path, and the team's messages arrive as Orca mail (answer them with agent-team, not Orca's reply).
 */
export function chatNote(bin: string): string {
  return [
    `${PLUGIN_MESSAGE_PREFIX} Ты работаешь как чат Orca, поэтому \`${TEAM_BIN}\` нет на твоём PATH. Запускай его полным путём:`,
    `  '${bin}' status`,
    `Сообщения команды от лида и других участников приходят как почта Orca (письмо от "Ensemble"). Отвечай инструментами \`${TEAM_BIN}\`, например ${M.report}, а не \`orca orchestration reply\`.`,
  ].join("\n");
}

/** A member's first message: who it is, then its first piece of work. */
export function memberStartPrompt(team: Team, role: RoleNote, work: string): string {
  return `${memberSystemPrompt(team, role)}\n\n${work}`;
}
