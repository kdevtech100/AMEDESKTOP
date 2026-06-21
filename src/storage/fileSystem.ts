import { File, Paths } from "expo-file-system";

export const saveFile = async (uri: string) => {
  const fileName = uri.split("/").pop();
  
  if (!fileName) {
    throw new Error("Invalid file URI");
  }

  // 1. Create a reference to the existing file you want to copy
  const sourceFile = new File(uri);

  // 2. Create a reference to the destination file in the Documents directory
  const destFile = new File(Paths.document, fileName);

  // 3. Copy it over
  await sourceFile.copy(destFile);

  // 4. Return the new URI string
  return destFile.uri;
};