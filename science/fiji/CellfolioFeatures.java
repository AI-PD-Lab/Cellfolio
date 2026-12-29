import ij.ImagePlus;
import ij.ImageStack;
import imagescience.feature.Differentiator;
import imagescience.feature.Edges;
import imagescience.feature.Hessian;
import imagescience.feature.Laplacian;
import imagescience.feature.Structure;
import imagescience.image.Aspects;
import imagescience.image.Image;
import java.util.Vector;

public final class CellfolioFeatures extends CellfolioIJ {
    public static void main(String[] args) {
        run(new CellfolioFeatures());
    }

    protected ImageStack transform(String action, ImagePlus image) {
        Image input=Image.wrap(image);
        input.aspects(flag(1) ? new Aspects(calibration.pixelWidth,calibration.pixelHeight,calibration.pixelDepth)
                              : new Aspects());
        Image result;
        switch (action) {
            case "derivative":
                result=new Differentiator().run(input,p[0],index(2),index(3),index(4));
                break;
            case "edges":
                result=new Edges().run(input,p[0],flag(2));
                break;
            case "laplacian":
                result=new Laplacian().run(input,p[0]);
                break;
            case "hessian":
                Vector<Image> hessian=new Hessian().run(input,p[0],flag(3));
                result=hessian.get(index(2));
                break;
            case "structure":
                Vector<Image> structure=new Structure().run(input,p[0],p[3]);
                result=structure.get(index(2));
                break;
            default:
                throw new IllegalArgumentException("Unknown feature");
        }
        return result.imageplus().getStack();
    }
}
