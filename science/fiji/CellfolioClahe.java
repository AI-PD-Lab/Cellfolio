import ij.ImagePlus;
import ij.ImageStack;
import mpicbg.ij.clahe.Flat;

public final class CellfolioClahe extends CellfolioIJ {
    public static void main(String[] args) {
        run(new CellfolioClahe());
    }

    protected ImageStack transform(String action, ImagePlus image) {
        if (!"clahe".equals(action)) throw new IllegalArgumentException("Expected CLAHE");
        image.getProcessor().resetMinAndMax();
        Flat engine=flag(3) ? Flat.getFastInstance() : Flat.getInstance();
        engine.run(image,index(0),index(1)-1,(float)p[2],null,false);
        return image.getStack();
    }
}
