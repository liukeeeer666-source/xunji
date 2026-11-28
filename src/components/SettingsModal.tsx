import React, { useRef, useState } from 'react';
import {
  Download,
  Loader2,
  Monitor,
  Moon,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AppSettings, NavMode, PhotoRecord, ThemeMode } from '../types';
import { exportBackupZip, importBackupZip } from '../services/storageService';

interface SettingsModalProps {
  settings: AppSettings;
  records: PhotoRecord[];
  onClose: () => void;
  onChangeSettings: (next: AppSettings) => void;
  onRefreshRecords: () => Promise<void>;
  onClearAll: () => Promise<void>;
  onToast: (msg: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  records,
  onClose,
  onChangeSettings,
  onRefreshRecords,
  onClearAll,
  onToast,
}) => {
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const locatedCount = records.filter((r) => r.latitude !== null && r.longitude !== null).length;
  const totalBytes = records.reduce((sum, r) => sum + (r.fileSize || 0), 0);

  const handleTheme = (theme: ThemeMode) => {
    onChangeSettings({ ...settings, theme });
  };

  const handleDefaultNav = (defaultNavMode: NavMode) => {
    onChangeSettings({ ...settings, defaultNavMode });
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const fileName = await exportBackupZip(records);
      onToast(`备份包已生成：${fileName}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '导出备份失败');
    } finally {
      setExporting(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImporting(true);
    try {
      const { imported, skipped } = await importBackupZip(file);
      await onRefreshRecords();
      onToast(
        skipped > 0
          ? `恢复完成：新增 ${imported} 条，跳过已存在 ${skipped} 条`
          : `恢复完成：成功导入 ${imported} 条寻迹记录`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : '导入备份失败，请选择寻迹 .zip 备份包');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">设置与数据备份</h2>
          <button className="modal-close" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* 外观主题 */}
          <div className="setting-section">
            <span className="field-label">外观主题</span>
            <div className="setting-card">
              <div className="setting-row">
                <div>
                  <div className="setting-row-title">深浅色模式</div>
                  <div className="setting-row-sub">支持随时手动切换或跟随 iPhone 系统</div>
                </div>
              </div>
              <div className="segmented" style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
                {(
                  [
                    { id: 'light', label: '浅色', icon: Sun },
                    { id: 'dark', label: '深色', icon: Moon },
                    { id: 'system', label: '跟随系统', icon: Monitor },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`seg-btn ${settings.theme === item.id ? 'active' : ''}`}
                      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '8px 6px' }}
                      onClick={() => handleTheme(item.id)}
                    >
                      <Icon size={14} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 默认出行方式 */}
          <div className="setting-section">
            <span className="field-label">默认导航偏好</span>
            <div className="setting-card">
              <div className="setting-row">
                <div>
                  <div className="setting-row-title">默认出行方式</div>
                  <div className="setting-row-sub">打开照片详情页时默认选中的路线模式</div>
                </div>
                <div className="segmented">
                  {(
                    [
                      { id: 'driving', label: '驾车' },
                      { id: 'walking', label: '步行' },
                      { id: 'riding', label: '骑行' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`seg-btn ${settings.defaultNavMode === m.id ? 'active' : ''}`}
                      onClick={() => handleDefaultNav(m.id)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 数据统计与备份 */}
          <div className="setting-section">
            <span className="field-label">数据存储与备份</span>
            <div className="setting-card">
              <div className="stat-grid">
                <div className="stat-item">
                  <div className="stat-val">{records.length}</div>
                  <div className="stat-lbl">照片总数</div>
                </div>
                <div className="stat-item">
                  <div className="stat-val">{locatedCount}</div>
                  <div className="stat-lbl">含定位点</div>
                </div>
                <div className="stat-item">
                  <div className="stat-val">{formatBytes(totalBytes)}</div>
                  <div className="stat-lbl">原图占用</div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleExport}
                  disabled={exporting || records.length === 0}
                >
                  {exporting ? <Loader2 size={17} className="spin" /> : <Download size={17} />}
                  <span>{exporting ? '正在打包备份...' : '一键导出完整备份 (.zip)'}</span>
                </button>

                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-strong)' }}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={importing}
                >
                  {importing ? <Loader2 size={17} className="spin" /> : <Upload size={17} />}
                  <span>{importing ? '正在恢复数据...' : '从备份包导入恢复 (.zip)'}</span>
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".zip,application/zip"
                  style={{ display: 'none' }}
                  onChange={handleImportFile}
                />
              </div>

              <div className="setting-row-sub" style={{ lineHeight: 1.55 }}>
                备份包内含所有高清原图与位置信息（records.json），可存入 iPhone「文件」或隔空投送至电脑；导入时会自动去重，不会覆盖现有记录。
              </div>
            </div>
          </div>

          {/* 危险区 */}
          {records.length > 0 && (
            <div className="setting-section">
              <div className="setting-card">
                {!confirmClear ? (
                  <button
                    type="button"
                    className="btn btn-danger-soft"
                    onClick={() => setConfirmClear(true)}
                  >
                    <Trash2 size={16} />
                    <span>清空所有本地照片记录</span>
                  </button>
                ) : (
                  <div style={{ display: 'flex', gap: 10 }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ flex: 1, background: 'var(--bg-surface)' }}
                      onClick={() => setConfirmClear(false)}
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ flex: 1, background: 'var(--danger)', color: '#fff' }}
                      onClick={async () => {
                        await onClearAll();
                        setConfirmClear(false);
                        onClose();
                      }}
                    >
                      确定清空全部
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 关于 */}
          <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-tertiary)', paddingTop: 4 }}>
            寻迹 v1.0.0 · 纯本地离线存储 · 内置高德(GCJ-02) / 百度(BD-09)精准坐标纠偏
          </div>
        </div>
      </div>
    </div>
  );
};
