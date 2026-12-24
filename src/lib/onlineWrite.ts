/** 서버가 저장했다고 답할 때까지 기다리는 시간. 한 번 늦으면 다음부터는 짧게 기다린다. */
const WAIT_MS = 3000;
const WAIT_AGAIN_MS = 300;
let late = false;

/**
 * 온라인 저장을 보내고 답을 기다린다. Firestore는 연결이 끊기면 쓰기를 들고 있다가 이어지면 보내고,
 * 그동안 답을 주지 않는다. 화면이 거기에 묶이지 않게 기다리는 시간에 끝을 둔다.
 * 서버가 거절하면 그대로 던지고, 답이 늦으면 false를 돌려준다.
 */
export async function sendWrite(write: Promise<void>): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waited = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), late ? WAIT_AGAIN_MS : WAIT_MS);
  });
  const sent = write.then(() => {
    late = false;
    return true;
  });
  // 기다리기를 그만둔 뒤에 거절되어도 처리되지 않은 오류로 남지 않게 한다
  sent.catch(() => {});
  try {
    const confirmed = await Promise.race([sent, waited]);
    if (!confirmed) late = true;
    return confirmed;
  } finally {
    clearTimeout(timer);
  }
}
