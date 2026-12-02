import Image from "next/image";
import { AgentAvatar } from "@/components/ui/AgentAvatar";

const shapes = ["clover", "ghost", "flower", "mech", "square", "orange", "hexagon", "star"] as const;
const deviceAgents = ["Builder", "Scout", "Reviewer"];

function Device({ kind }: { kind: "laptop" | "desktop" }) {
  const laptop = kind === "laptop";
  return (
    <div className={`setup-device setup-${kind}`}>
      <div className="setup-screen">
        <div className="setup-screen-rail">
          {deviceAgents.map((name) => (
            <span key={name}><i className="setup-agent-mark" />{name}</span>
          ))}
        </div>
        <div className="setup-screen-chat">
          <b className="setup-chat-title">Builder</b>
          <span className="setup-chat-prompt">Which status needs a decision?</span>
          <div className="setup-chat-response">
            <i className="setup-agent-mark" />
            <span className="setup-chat-reply">Use pending for requests awaiting approval.</span>
          </div>
          <span className="setup-chat-input">Message Builder</span>
        </div>
      </div>
      <div className="setup-device-base">
        {laptop && <div className="setup-keyboard">
          {Array.from({ length: 20 }, (_, key) => <span key={key} />)}
        </div>}
      </div>
      <div className="setup-platform">
        {(laptop ? ["macos"] : ["windows", "linux"]).map(os => (
          <Image key={os} src={`/landing/${os}.svg`} width={12} height={12} alt="" />
        ))}
        {laptop ? "macOS" : "Windows and Linux"}
      </div>
    </div>
  );
}

export default function GettingStarted() {
  return (
    <section className="wrap setup-showcase" id="getting-started" aria-labelledby="setup-title">
      <h2 id="setup-title" className="rv">from a fresh project<br />to your first checkpoint.</h2>
      <ol className="setup-steps">
        <li className="rv">
          <span className="setup-number" aria-hidden="true">1</span>
          <h3>add a project</h3>
          <p>Sign in, then import a folder or connect a public repository.</p>
          <a className="setup-example setup-cta" href="/workspace">open workspace <span aria-hidden="true">↗</span></a>
        </li>
        <li className="rv">
          <span className="setup-number" aria-hidden="true">2</span>
          <h3>start a thread</h3>
          <p>Name the task and pick a configured model for the conversation.</p>
          <a className="setup-example setup-model" href="#models">✦ model options</a>
        </li>
        <li className="rv">
          <span className="setup-number" aria-hidden="true">3</span>
          <h3>open the worktree</h3>
          <p>Open Files in the worktree for this task and save your edit on its branch.</p>
          <div className="setup-example setup-bots" aria-hidden="true">
            {shapes.map((type, index) => <AgentAvatar key={type} type={type} size={36} seed={index / shapes.length} />)}
          </div>
        </li>
        <li className="rv">
          <span className="setup-number" aria-hidden="true">4</span>
          <h3>check the diff</h3>
          <p>Read the changes and give the checkpoint a name you can recognize.</p>
          <p className="setup-example setup-prompt">“Add the Pending filter”</p>
        </li>
      </ol>

      <div className="setup-devices-heading rv">
        <h3>one workspace.<br />every computer.</h3>
        <p>Use the browser workspace on macOS, Windows or Linux. On macOS and Windows, the desktop app also lets you follow the thread from the notch.</p>
      </div>
      <figure className="setup-scene rv" aria-label="Readcode shown on a Mac laptop and a Windows or Linux desktop">
        <div className="setup-devices" aria-hidden="true"><Device kind="laptop" /><Device kind="desktop" /></div>
      </figure>
    </section>
  );
}
