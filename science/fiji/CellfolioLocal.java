import fiji.threshold.Auto_Local_Threshold;
import ij.ImagePlus;
import ij.ImageStack;

public final class CellfolioLocal extends CellfolioIJ {
    public static void main(String[] args) {
        run(new CellfolioLocal());
    }

    protected ImageStack transform(String action, ImagePlus image) {
        if (!"local".equals(action)) throw new IllegalArgumentException("Expected local threshold");
        String[] methods={"Phansalkar","Bernsen","Contrast","Mean","Median","MidGrey","Niblack","Otsu","Sauvola"};
        Object[] out=new Auto_Local_Threshold().exec(image,methods[index(0)],index(1),p[2],p[3],!flag(4));
        if (out!=null && out.length>0 && out[0] instanceof ImagePlus) image=(ImagePlus)out[0];
        return image.getStack();
    }
}
