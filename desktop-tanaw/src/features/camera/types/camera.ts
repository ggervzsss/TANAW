import type { Camera } from "../../../types/enterprise";

export type CameraFormValues = {
  name: string;
  cameraHost: string;
  cameraBrand?: Camera["cameraBrand"];
  rtsp: string;
  zone: string;
  username: string;
  password: string;
};

export type CameraConfig = Camera["config"];
