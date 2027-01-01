import { Btn, Ic, Modal } from "./rap_kit";
import { goRoute } from "./live";

export type Applied = { title: string; company: string };

/** "Application sent": one clear confirmation with the way to the job tracker (flows.md broken #9). */
export function ApplySuccess({ applied, onClose }: { applied: Applied | null; onClose: () => void }) {
  return (
    <Modal open={!!applied} onClose={onClose} title="Application sent">
      <div className="rap-apply-done" role="status">
        <span className="rap-apply-done-icon rap-celebrate" aria-hidden="true">
          <Ic n="check" s={32} />
        </span>
        <p className="rap-apply-done-title">You applied to {applied?.company}</p>
        <p className="rap-apply-done-text">
          {applied?.title}. Follow it in your job tracker: you will see when the employer replies.
        </p>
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
