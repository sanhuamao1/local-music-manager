export default function Toolbar({ folderPath, isScanning, onSelectFolder, onSync }) {
  return (
    <div className="toolbar">
      <button onClick={onSelectFolder} disabled={isScanning}>
        📁 {folderPath ?? '未选择文件夹'}
      </button>
      <button onClick={onSync} disabled={isScanning}>
        {isScanning ? (
          <>
            <span className="spinner" /> 同步中...
          </>
        ) : (
          '🔄 同步'
        )}
      </button>
    </div>
  );
}
