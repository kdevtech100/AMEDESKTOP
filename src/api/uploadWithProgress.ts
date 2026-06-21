// 1. Modern API for local file handling
import { File, Paths } from 'expo-file-system';
// 2. Legacy API strictly for the cellular network upload tasks
import * as FileSystemLegacy from 'expo-file-system/legacy';

import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';
import { getToken } from '../storage/secureStore';

const BASE_URL = 'https://react.orderup.com.ng';

// ── 1. LOCAL FILE SAVING HELPER ──────────────────────────────────────────
export const saveFile = async (uri: string) => {
  const fileName = uri.split("/").pop();
  
  if (!fileName) {
    throw new Error("Invalid file URI");
  }

  // Create references using the modern Expo FileSystem classes
  const sourceFile = new File(uri);
  const destFile = new File(Paths.document, fileName);

  // Copy it to the persistent Documents directory to survive cache clears
  await sourceFile.copy(destFile);

  return destFile.uri;
};

// ── 2. FOR MULTIPART FORMS WITH FILE ─────────────────────────────────────
export const uploadFormWithFile = async (
  endpoint: string,
  fields: Record<string, string>,
  fileField?: { fieldName: string; uri: string }
) => {
  const token = await getToken();

  // Standard JSON fetch for text-only payloads
  if (!fileField) {
    const response = await fetch(BASE_URL + endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(fields),
    });
    return response.json();
  }

  // ── Electron / Web ──────────────────────────────────────────────────────
  if (Platform.OS === 'web') {
    const formData = new FormData();
    Object.entries(fields).forEach(([key, value]) => formData.append(key, value));

    let fileBlob: Blob;
    if (fileField.uri.startsWith('blob:') || fileField.uri.startsWith('http')) {
      const res = await fetch(fileField.uri);
      fileBlob = await res.blob();
    } else {
      const fs = (window as any).require('fs');
      const buffer = fs.readFileSync(fileField.uri.replace('file://', ''));
      fileBlob = new Blob([buffer], { type: 'image/jpeg' });
    }

    formData.append(fileField.fieldName, fileBlob, 'photo.jpg');

    const response = await fetch(BASE_URL + endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        // ⚠️ No Content-Type — fetch sets it with the boundary automatically
      },
      body: formData,
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error((err as any).message || `Server error (${response.status})`);
    }
    return response.json();
  }

  // ── iOS / Android ───────────────────────────────────────────────────────
  try {
    // A. FORCE RESIZE & COMPRESS
    const imageRef = await ImageManipulator.manipulate(fileField.uri)
      .resize({ width: 1200 })
      .renderAsync();

    const compressResult = await imageRef.saveAsync({
      compress: 0.7,
      format: SaveFormat.JPEG,
    });

    // B. SAVE LOCALLY (Move from temporary cache to permanent folder)
    const savedLocalUri = await saveFile(compressResult.uri);
    const finalUri = Platform.OS === 'android' ? savedLocalUri : savedLocalUri.replace('file://', '');

    // C. NATIVE FILESYSTEM UPLOAD (Cellular-safe)
    const response = await FileSystemLegacy.uploadAsync(
      BASE_URL + endpoint,
      finalUri,
      {
        fieldName: fileField.fieldName,
        httpMethod: 'POST',
        uploadType: FileSystemLegacy.FileSystemUploadType.MULTIPART,
        parameters: fields,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      }
    );

    // D. HANDLE RESPONSE
    if (response.status >= 200 && response.status < 300) {
      try {
        return JSON.parse(response.body);
      } catch (e) {
        return { message: "Upload success, but invalid JSON returned." };
      }
    } else {
      let errorMsg = `Server Error (${response.status})`;
      try {
        const errJson = JSON.parse(response.body);
        errorMsg = errJson.message || errorMsg;
      } catch (e) {}
      throw new Error(errorMsg);
    }
  } catch (err) {
    console.error("Upload error:", err);
    throw new Error("Failed to process or upload image on this network.");
  }
};


// ── 3. FOR ASSESSMENT MEDIA WITH PROGRESS ────────────────────────────────
export const uploadWithProgress = async (
  endpoint: string,
  fields: Record<string, string>,
  filePaths: string[],
  onProgress?: (progress: number) => void
) => {
  const token = await getToken();
  if (filePaths.length === 0) throw new Error("No files provided for upload.");

  try {
    const originalUri = filePaths[0];
    const extension = originalUri.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
    const isImage = ['jpg', 'jpeg', 'png', 'webp', 'heic'].includes(extension);

    // ── ELECTRON / WEB ────────────────────────────────────────────────────
    if (Platform.OS === 'web') {
      return new Promise(async (resolve, reject) => {
        try {
          const uploadParameters = {
            ...fields,
            extra_files: filePaths.length > 1 ? JSON.stringify(filePaths.slice(1)) : '[]',
          };

          const formData = new FormData();
          Object.keys(uploadParameters).forEach(key =>
            formData.append(key, (uploadParameters as any)[key])
          );

          let fileBlob: Blob;
          if (originalUri.startsWith('blob:') || originalUri.startsWith('http')) {
            const res = await fetch(originalUri);
            fileBlob = await res.blob();
          } else {
            const fs = (window as any).require('fs');
            const buffer = fs.readFileSync(originalUri.replace('file://', ''));
            fileBlob = new Blob([buffer], { type: isImage ? 'image/jpeg' : 'video/mp4' });
          }

          formData.append('file', fileBlob, 'upload_media');

          const xhr = new XMLHttpRequest();
          xhr.open('POST', BASE_URL + endpoint);
          xhr.setRequestHeader('Authorization', `Bearer ${token}`);
          xhr.setRequestHeader('Accept', 'application/json');

          if (onProgress) {
            xhr.upload.onprogress = (e) => {
              if (e.lengthComputable) onProgress((e.loaded / e.total) * 100);
            };
          }

          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve(JSON.parse(xhr.response));
            } else {
              reject(new Error(`Server Error (${xhr.status})`));
            }
          };
          xhr.onerror = () => reject(new Error("Connection interrupted."));
          xhr.send(formData);
        } catch (err) {
          reject(err);
        }
      });
    }

    // ── 1. RESTORED: CHECK IF FILE IS ALREADY PERMANENT ──────────────────
    // On PC, we check if it's already in your offline media folder
    const isAlreadyPermanent = originalUri.includes('/files/offline_media/');

    let finalUri = originalUri;

    if (isAlreadyPermanent) {
      // ── 2. RESTORED: VERIFY FILE ACTUALLY EXISTS ───────────────────────
      try {
        const checkResponse = await fetch(originalUri, { method: 'HEAD' });
        if (!checkResponse.ok && checkResponse.status !== 0) {
          throw new Error(); // Trigger the catch block below
        }
      } catch (e) {
        // Keeps your exact error message so your UI doesn't break
        throw new Error(`Media file not found on device: ${originalUri.split('/').pop()}`);
      }
      
      finalUri = originalUri;
    } else {
      // Fresh capture — process it
      if (isImage) {
        const imageRef = await ImageManipulator.manipulate(originalUri)
          .resize({ width: 1200 })
          .renderAsync();
        const result = await imageRef.saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
        finalUri = await saveFile(result.uri);
      }
      // Video compression skipped for PC (FFMPEG avoidance)
    }

    const uploadParameters = {
      ...fields,
      extra_files: filePaths.length > 1 ? JSON.stringify(filePaths.slice(1)) : '[]',
    };

    // ── 3. NATIVE-STYLE UPLOAD TASK (PC VERSION) ─────────────────────────
    return new Promise(async (resolve, reject) => {
      try {
        const formData = new FormData();
        Object.keys(uploadParameters).forEach(key => formData.append(key, (uploadParameters as any)[key]));
        
        const fileRes = await fetch(finalUri);
        const blob = await fileRes.blob();
        formData.append('file', blob, 'upload_media');

        const xhr = new XMLHttpRequest();
        xhr.open('POST', BASE_URL + endpoint);
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.setRequestHeader('Accept', 'application/json');

        if (onProgress) {
          xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) onProgress((e.loaded / e.total) * 100);
          };
        }

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(JSON.parse(xhr.response));
          } else {
            reject(new Error(`Server Error (${xhr.status})`));
          }
        };
        xhr.onerror = () => reject(new Error("Connection interrupted."));
        xhr.send(formData);
      } catch (err) {
        reject(err);
      }
    });

  } catch (error: any) {
    console.error("Upload with progress error:", error);
    throw new Error(error.message || "Connection interrupted. Failed to upload media.");
  }
};