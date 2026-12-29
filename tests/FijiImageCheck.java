// Optional independent test using ij.jar as shipped in Fiji. Java 11 or newer.
import ij.ImagePlus;
import ij.CompositeImage;
import ij.io.Opener;
import ij.io.FileSaver;
import ij.measure.Calibration;
import java.awt.Color;

public class FijiImageCheck {
    private static void check(boolean ok, String field) {
        if (!ok) throw new AssertionError(field);
    }
    public static void main(String[] args) throws Exception {
        ImagePlus stack = new Opener().openImage(args[0]);
        check(stack != null && stack.isComposite(), "composite");
        check(stack.getNChannels()==2 && stack.getNSlices()==9 && stack.getNFrames()==1,"dimensions");
        check(stack.getBitDepth()==16 && stack.getWidth()==400 && stack.getHeight()==300,"pixels");
        check(stack.getStack().getSliceLabel(1).equals("Core") && stack.getStack().getSliceLabel(18).equals("Edge"),"labels");
        Calibration cal = stack.getCalibration();
        check(Math.abs(cal.pixelWidth-.35)<1e-6 && Math.abs(cal.pixelHeight-.42)<1e-6 &&
              Math.abs(cal.pixelDepth-1.5)<1e-6, "spatial calibration " + cal);
        check(cal.getUnit().equals("µm")||cal.getUnit().equals("micron"),"spatial unit " + cal.getUnit());
        check(stack.getOverlay()!=null && stack.getOverlay().size()==2,"regions");
        check(stack.getOverlay().get(0).getZPosition()==5 && stack.getOverlay().get(1).getCPosition()==2,"region positions");
        check(stack.getRoi()!=null && stack.getRoi().getName().equals("Cell"),"current selection");
        check(stack.getLuts()[0].getRGB(255)==Color.CYAN.getRGB(),"cyan");
        check(stack.getLuts()[1].getRGB(255)==Color.MAGENTA.getRGB(),"magenta");
        check(stack.getLuts()[0].min==500 && stack.getLuts()[1].max==35000, "channel ranges");
        int idx = stack.getStackIndex(2,7,1);
        check(stack.getStack().getProcessor(idx).get(23,47)==Integer.parseInt(args[3]),"plane order");
        check(new FileSaver(stack).saveAsTiffStack(args[1]),"write stack");
        ImagePlus time = new Opener().openImage(args[2]);
        check(time.getNFrames()==16 && time.getNSlices()==1 && time.getCalibration().frameInterval==2,"time interval");
    }
}
