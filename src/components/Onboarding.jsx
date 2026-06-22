export default function Onboarding({ onSelectFolder, isLoading }) {
  return (
    <div className="onboarding">
      <h1>MP3 管理器</h1>
      <p>选择你的音乐文件夹开始使用</p>
      <button onClick={onSelectFolder} disabled={isLoading}>
        {isLoading ? (
          <>
            <span className="spinner" /> 扫描中...
          </>
        ) : (
          '📁 选择文件夹'
        )}
      </button>
    </div>
  );
}
