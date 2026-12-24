import "./drapes.css";

/** 화면이 바뀔 때 새 화면 위에서 갈라지는 막. 새 화면은 이미 아래에 있어 기다릴 것이 없다. */
export function Drapes() {
  return (
    <div className="drapes" aria-hidden="true">
      <i />
      <i />
    </div>
  );
}
