import {
  PermissionsAndroid,
  Platform,
  type TurboModule,
  TurboModuleRegistry,
} from 'react-native';

interface CameraModule extends TurboModule {
  requestDeviceCameraAuthorization(): Promise<boolean>;
}

// 카메라를 써도 되는지 묻는다. 전에 답했으면 묻지 않고 그 답을 돌려준다.
export async function askCamera(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      const camera = PermissionsAndroid.PERMISSIONS.CAMERA;
      const answer = await PermissionsAndroid.request(camera);
      return answer === PermissionsAndroid.RESULTS.GRANTED;
    }
    const module = TurboModuleRegistry.get<CameraModule>('RNCameraKitModule');
    return (await module?.requestDeviceCameraAuthorization()) ?? false;
  } catch {
    return false;
  }
}
