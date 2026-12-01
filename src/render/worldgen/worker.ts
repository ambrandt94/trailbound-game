/** Module worker for World Gen: planet bakes, on-demand chunk maps and dev explore areas. */
import { replyTransfer, runJob, type WorldGenJob, type WorldGenReply } from './jobs';

interface WorkerScope {
  onmessage: ((event: MessageEvent<WorldGenJob>) => void) | null;
  postMessage(message: WorldGenReply, transfer: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  const job = event.data;
  try {
    const reply = runJob(job, (done) =>
      scope.postMessage({ type: 'progress', id: job.id, done }, []),
    );
    scope.postMessage(reply, replyTransfer(reply));
  } catch (error) {
    scope.postMessage(
      {
        type: 'error',
        id: job.id,
        message: error instanceof Error ? error.message : String(error),
      },
      [],
    );
  }
};
