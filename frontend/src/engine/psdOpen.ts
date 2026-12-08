import { pools } from "./index";
import { convertOnServer } from "./server";

/** the psd itself when it decodes on the device, else a png the server flattened it into */
export async function openablePsd(file: File, allowServer: boolean): Promise<File> {
  try {
    await pools.image.run((api) => api.probe(file, "psd"));
    return file;
  } catch (e) {
    if ((e as Error).name !== "LocalUnsupported") throw e;
    if (!allowServer) throw new Error("This PSD can only be opened with the server, which is turned off in settings.");
    const r = await convertOnServer(file, file.name, "png", "convert", {}, () => {});
    return new File([r.blob], `${file.name.replace(/\.[^.]+$/, "")}.png`, { type: "image/png" });
  }
}
