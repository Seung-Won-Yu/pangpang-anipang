import { Component, type ReactNode } from "react";
import { Scene } from "./Scene";

/** 화면을 그리지 못하면(새 버전이 올라가 조각 파일이 사라진 때 등) 흰 화면 대신 다시 여는 단추를 보여 준다. */
export class Crash extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="screen crash">
        <Scene />
        <h1>화면을 열지 못했어요</h1>
        <p>기록은 그대로 있어요. 연결을 확인하고 다시 열어 주세요.</p>
        <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
          다시 열기
        </button>
      </main>
    );
  }
}
