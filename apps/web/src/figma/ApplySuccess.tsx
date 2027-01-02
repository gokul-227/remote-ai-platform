import { Btn, Ic, Modal } from "./rap_kit";
import { goRoute } from "./live";

export type Applied = { title: string; company: string; files?: string[] };

/** "Application sent": one clear confirmation with the way to the job tracker (flows.md broken #9). */
export function ApplySuccess({ applied, onClose }: { applied: Applied | null; onClose: () => void }) {
  return (
    <Modal open={!!applied} onClose={onClose} title="Application sent">
      <div className="rap-apply-done" role="status">
        <span className="rap-apply-done-icon rap-celebrate" aria-hidden="true">
          <Ic n="check" s={32} />
        </span>
        <p className="rap-apply-done-title">{applied?.title}</p>
        <p className="rap-apply-done-text">
          Sent to {applied?.company}
        </p>
        <div className="rap-apply-receipt">
          <strong>{applied?.files?.length ? "Files sent" : "No files attached"}</strong>
          {applied?.files?.map((name, i) => <div key={i}>{name}</div>)}
        </div>
        <Btn
          full
          onClick={() => {
            onClose();
            goRoute("applications");
          }}
        >
          See it in your job tracker
        </Btn>
        <Btn v="gray" full onClick={onClose}>
          Keep looking
        </Btn>
      </div>
    </Modal>
  );
}
