import { Capacitor } from '@capacitor/core';
import { AppLauncher } from '@capacitor/app-launcher';
import type { MapProvider, NavMode } from '../types';
import { wgs84ToBd09, wgs84ToGcj02 } from './coordTransform';

export interface LaunchNavResult {
  success: boolean;
  message: string;
}

/**
 * 根据地图平台与出行方式生成 iOS 原生 URL Scheme 与 Web 兜底链接
 */
export function buildMapUrls(
  provider: MapProvider,
  wgsLat: number,
  wgsLng: number,
  label: string,
  mode: NavMode
): { nativeUrl: string; webUrl: string; providerName: string } {
  const safeName = encodeURIComponent(label.trim() || '寻迹拍摄地点');

  if (provider === 'amap') {
    // 高德使用 GCJ-02 坐标系（dev=0 表示无需高德二次偏移）
    const gcj = wgs84ToGcj02(wgsLat, wgsLng);
    const lat = gcj.lat.toFixed(6);
    const lng = gcj.lng.toFixed(6);
    // t: 0=驾车, 2=步行, 3=骑行
    const t = mode === 'driving' ? 0 : mode === 'walking' ? 2 : 3;
    return {
      providerName: '高德地图',
      nativeUrl: `iosamap://path?sourceApplication=xunji&dlat=${lat}&dlon=${lng}&dname=${safeName}&dev=0&t=${t}`,
      webUrl: `https://uri.amap.com/navigation?to=${lng},${lat},${safeName}&mode=${mode === 'driving' ? 'car' : mode === 'walking' ? 'walk' : 'ride'}&src=xunji&callnative=1`,
    };
  }

  if (provider === 'baidu') {
    // 百度使用 BD-09 坐标系（coord_type=bd09ll）
    const bd = wgs84ToBd09(wgsLat, wgsLng);
    const lat = bd.lat.toFixed(6);
    const lng = bd.lng.toFixed(6);
    const bdMode = mode === 'driving' ? 'driving' : mode === 'walking' ? 'walking' : 'riding';
    return {
      providerName: '百度地图',
      nativeUrl: `baidumap://map/direction?destination=name:${safeName}|latlng:${lat},${lng}&coord_type=bd09ll&mode=${bdMode}&src=ios.xunji.photomap`,
      webUrl: `https://api.map.baidu.com/direction?destination=latlng:${lat},${lng}|name:${safeName}&mode=${bdMode}&coord_type=bd09ll&output=html&src=webapp.xunji`,
    };
  }

  // 苹果自带地图（中国区同样使用 GCJ-02 渲染）
  const gcj = wgs84ToGcj02(wgsLat, wgsLng);
  const lat = gcj.lat.toFixed(6);
  const lng = gcj.lng.toFixed(6);
  const dirflg = mode === 'driving' ? 'd' : mode === 'walking' ? 'w' : 'c';
  return {
    providerName: '苹果地图',
    nativeUrl: `maps://?daddr=${lat},${lng}&dirflg=${dirflg}&q=${safeName}`,
    webUrl: `https://maps.apple.com/?daddr=${lat},${lng}&dirflg=${dirflg}&q=${safeName}`,
  };
}

/**
 * 一键拉起第三方地图导航（iOS 原生优先调客户端，未安装则友好提示或打开网页版）
 */
export async function launchMapNavigation(
  provider: MapProvider,
  wgsLat: number,
  wgsLng: number,
  label: string,
  mode: NavMode
): Promise<LaunchNavResult> {
  const { nativeUrl, webUrl, providerName } = buildMapUrls(provider, wgsLat, wgsLng, label, mode);

  if (Capacitor.isNativePlatform()) {
    try {
      const check = await AppLauncher.canOpenUrl({ url: nativeUrl });
      if (check.value) {
        await AppLauncher.openUrl({ url: nativeUrl });
        return { success: true, message: `正在打开${providerName}...` };
      }
      // 未检测到客户端时，尝试直接拉起一次，或提示未安装并跳转网页兜底
      if (provider !== 'apple') {
        await AppLauncher.openUrl({ url: webUrl });
        return {
          success: true,
          message: `未检测到${providerName}客户端，已为你打开网页版导航`,
        };
      }
      await AppLauncher.openUrl({ url: nativeUrl });
      return { success: true, message: `正在打开${providerName}...` };
    } catch {
      // 兜底直接通过 location 跳转
      window.location.href = nativeUrl;
      return { success: true, message: `已尝试唤起${providerName}` };
    }
  }

  // Windows / 桌面浏览器预览环境：直接新标签页打开网页地图路线规划，方便验证坐标准确性
  window.open(webUrl, '_blank', 'noopener,noreferrer');
  return {
    success: true,
    message: `浏览器预览模式：已打开${providerName}网页路线（装到 iPhone 后将直接唤起客户端）`,
  };
}
