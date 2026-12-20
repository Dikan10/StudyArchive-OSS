import type { Icon } from '@phosphor-icons/react';
import * as phosphor from '@phosphor-icons/react/dist/ssr';

/**
 * Every icon in the interface comes from here, so the interface has one icon weight.
 * Phosphor's regular strokes are about 1.5px thick; the 2px borders and medium-weight type of this design need bold
 * beside them. A mark that means "done" passes weight="fill" on purpose (a filled check is the one exception).
 * To use another icon, add it below rather than importing from the library.
 */
const bold = (Glyph: Icon): Icon => ((props) => <Glyph weight="bold" {...props} />) as Icon;

export const ArrowClockwise = bold(phosphor.ArrowClockwise);
export const ArrowDown = bold(phosphor.ArrowDown);
export const ArrowLeft = bold(phosphor.ArrowLeft);
export const ArrowRight = bold(phosphor.ArrowRight);
export const ArrowSquareOut = bold(phosphor.ArrowSquareOut);
export const ArrowUp = bold(phosphor.ArrowUp);
export const ArrowUUpLeft = bold(phosphor.ArrowUUpLeft);
export const BookOpenText = bold(phosphor.BookOpenText);
export const Buildings = bold(phosphor.Buildings);
export const ChartBar = bold(phosphor.ChartBar);
export const CheckCircle = bold(phosphor.CheckCircle);
export const ClockCounterClockwise = bold(phosphor.ClockCounterClockwise);
export const Copy = bold(phosphor.Copy);
export const DiceFive = bold(phosphor.DiceFive);
export const DownloadSimple = bold(phosphor.DownloadSimple);
export const Exam = bold(phosphor.Exam);
export const Eye = bold(phosphor.Eye);
export const EyeSlash = bold(phosphor.EyeSlash);
export const FileDoc = bold(phosphor.FileDoc);
export const FilePdf = bold(phosphor.FilePdf);
export const FilePpt = bold(phosphor.FilePpt);
export const Flag = bold(phosphor.Flag);
export const ImageBroken = bold(phosphor.ImageBroken);
export const ImageSquare = bold(phosphor.ImageSquare);
export const Key = bold(phosphor.Key);
export const ListChecks = bold(phosphor.ListChecks);
export const MagnifyingGlass = bold(phosphor.MagnifyingGlass);
export const MagnifyingGlassMinus = bold(phosphor.MagnifyingGlassMinus);
export const MagnifyingGlassPlus = bold(phosphor.MagnifyingGlassPlus);
export const Notebook = bold(phosphor.Notebook);
export const PencilSimple = bold(phosphor.PencilSimple);
export const Plus = bold(phosphor.Plus);
export const Prohibit = bold(phosphor.Prohibit);
export const SignOut = bold(phosphor.SignOut);
export const Trash = bold(phosphor.Trash);
export const UploadSimple = bold(phosphor.UploadSimple);
export const UsersThree = bold(phosphor.UsersThree);
export const Warning = bold(phosphor.Warning);
export const WarningCircle = bold(phosphor.WarningCircle);
export const X = bold(phosphor.X);
