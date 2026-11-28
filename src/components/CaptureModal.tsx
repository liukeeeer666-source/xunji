import React, { useState } from 'react';
import {
  Check,
  Crosshair,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import type { CaptureDraft, LocationSource } from '../types';
import { formatCoordinate, parseManualCoordinate } from '../utils/coordTransform';
import { getCurrentGpsPosition } from '../services/nativeBridge';

interface CaptureModalProps {
  draft: CaptureDraft;
  availableTags: string[];
  onClose: () => void;
  onAddCustomTag: (tag: string) => void;
  onSave: (payload: {
    title: string;
    note: string;
    tags: string[];
    latitude: number | null;
    longitude: number | null;
    accuracy: number | null;
    locationSource: LocationSource;
  }) => Promise<void>;
}

/** 格式化默认地点标题 */
function defaultTitleFromTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())} 拍摄点`;
}

export const CaptureModal: React.FC<CaptureModalProps> = ({
  draft,
  availableTags,
  onClose,
  onAddCustomTag,
  onSave,
}) => {
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState('');

  const [latitude, setLatitude] = useState<number | null>(draft.latitude);
  const [longitude, setLongitude] = useState<number | null>(draft.longitude);
  const [accuracy, setAccuracy] = useState<number | null>(draft.accuracy);
  const [locationSource, setLocationSource] = useState<LocationSource>(draft.locationSource);

  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [showManualCoord, setShowManualCoord] = useState(false);
  const [manualCoordInput, setManualCoordInput] = useState('');
  const [saving, setSaving] = useState(false);

  const hasCoord = latitude !== null && longitude !== null;

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleCreateTag = () => {
    const clean = newTagInput.trim().slice(0, 12);
    if (!clean) return;
    onAddCustomTag(clean);
    if (!selectedTags.includes(clean)) {
      setSelectedTags((prev) => [...prev, clean]);
    }
    setNewTagInput('');
  };

  const handleRelocate = async () => {
    setLocating(true);
    setLocError(null);
    try {
      const gps = await getCurrentGpsPosition();
      setLatitude(gps.latitude);
      setLongitude(gps.longitude);
      setAccuracy(gps.accuracy);
      setLocationSource('gps');
      setShowManualCoord(false);
    } catch (err) {
      setLocError(err instanceof Error ? err.message : '定位失败，请检查定位权限');
    } finally {
      setLocating(false);
    }
  };

  const handleApplyManualCoord = () => {
    const parsed = parseManualCoordinate(manualCoordInput);
    if (!parsed) {
      setLocError('坐标格式不正确，请输入如 39.908722, 116.397499');
      return;
    }
    setLatitude(parsed.lat);
    setLongitude(parsed.lng);
    setAccuracy(null);
    setLocationSource('manual');
    setLocError(null);
    setShowManualCoord(false);
  };

  const handleUseDemoCoord = () => {
    // 浏览器桌面端测试用示例坐标（北京天安门 WGS-84）
    setLatitude(39.907333);
    setLongitude(116.391244);
    setAccuracy(10);
    setLocationSource('manual');
    setLocError(null);
    setShowManualCoord(false);
  };

  const handleConfirmSave = async () => {
    setSaving(true);
    try {
      await onSave({
        title: title.trim() || defaultTitleFromTime(draft.capturedAt),
        note: note.trim(),
        tags: selectedTags,
        latitude,
        longitude,
        accuracy,
        locationSource,
      });
    } finally {
      setSaving(false);
    }
  };

  const sourceLabel =
    locationSource === 'exif'
      ? '已从照片 EXIF 读取拍摄位置'
      : locationSource === 'gps'
        ? `已获取当前 GPS 定位${accuracy ? `（精度 ±${accuracy}m）` : ''}`
        : locationSource === 'manual'
          ? '已设置手动坐标'
          : draft.entryType === 'album'
            ? '该照片未包含 EXIF 位置信息'
            : '暂未获取到 GPS 定位';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">
            {draft.entryType === 'album' ? '相册导入 · 确认位置' : '保存寻迹照片'}
          </h2>
          <button className="modal-close" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* 照片预览 */}
          <div className="preview-box">
            <img src={draft.thumbnailDataUrl} alt="照片预览" className="preview-img" />
          </div>

          {/* 位置信息卡片 */}
          <div className="loc-status-card">
            <div className="loc-status-top">
              <div className={`loc-badge-row ${hasCoord ? 'ok' : 'warn'}`}>
                <MapPin size={15} />
                <span>{sourceLabel}</span>
              </div>
              <button
                type="button"
                className="inline-link-btn"
                onClick={handleRelocate}
                disabled={locating}
              >
                {locating ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />}
                <span>{hasCoord ? '重新定位' : '使用当前位置'}</span>
              </button>
            </div>

            {hasCoord && (
              <div className="coord-text">
                WGS-84：{formatCoordinate(latitude, longitude)}
              </div>
            )}

            {locError && (
              <div style={{ fontSize: 12.5, color: 'var(--danger)' }}>{locError}</div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="inline-link-btn"
                onClick={() => setShowManualCoord((v) => !v)}
              >
                <Crosshair size={13} />
                <span>{showManualCoord ? '收起手动输入' : '手动输入/粘贴经纬度'}</span>
              </button>

              {!Capacitor.isNativePlatform() && !hasCoord && (
                <button
                  type="button"
                  className="inline-link-btn"
                  onClick={handleUseDemoCoord}
                >
                  <span>填入示例坐标（桌面测试）</span>
                </button>
              )}
            </div>

            {showManualCoord && (
              <div className="custom-tag-row">
                <input
                  className="text-input"
                  style={{ padding: '8px 11px', fontSize: 13.5 }}
                  placeholder="例如：39.908722, 116.397499"
                  value={manualCoordInput}
                  onChange={(e) => setManualCoordInput(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleApplyManualCoord}
                >
                  应用
                </button>
              </div>
            )}
          </div>

          {/* 地点名称 */}
          <div className="field-group">
            <label className="field-label">地点名称（选填）</label>
            <input
              className="text-input"
              placeholder={defaultTitleFromTime(draft.capturedAt)}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={40}
            />
          </div>

          {/* 备注 */}
          <div className="field-group">
            <label className="field-label">备注说明（选填）</label>
            <textarea
              className="text-area"
              placeholder="例如：地下二层 B 区 088 车位、路口右转小巷里的面馆..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={300}
            />
          </div>

          {/* 分类标签 */}
          <div className="field-group">
            <label className="field-label">分类标签</label>
            <div className="tag-selector">
              {availableTags.map((tag) => {
                const selected = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    className={`tag-chip ${selected ? 'selected' : ''}`}
                    onClick={() => toggleTag(tag)}
                  >
                    {selected && <Check size={13} />}
                    <span>{tag}</span>
                  </button>
                );
              })}
            </div>
            <div className="custom-tag-row">
              <input
                className="text-input"
                style={{ padding: '8px 11px', fontSize: 13.5 }}
                placeholder="新增自定义标签（如：露营、客户）"
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleCreateTag();
                  }
                }}
                maxLength={12}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleCreateTag}
              >
                <Plus size={14} />
                <span>添加</span>
              </button>
            </div>
          </div>

          {/* 保存按钮 */}
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', marginTop: 4 }}
            onClick={handleConfirmSave}
            disabled={saving}
          >
            {saving ? <Loader2 size={18} className="spin" /> : <Check size={18} />}
            <span>{saving ? '正在保存...' : '保存到寻迹'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
