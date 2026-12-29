// Optional headless interop check against the ImageJ jar shipped with Fiji (JDK 11+).
import ij.gui.Roi;
import ij.gui.ShapeRoi;
import ij.io.RoiDecoder;
import ij.io.RoiEncoder;
import java.io.*;
import java.util.zip.*;

public class FijiRoiCheck {
    private static void check(boolean ok, String field) {
        if (!ok) throw new AssertionError(field);
    }

    public static void main(String[] args) throws Exception {
        try (
            ZipInputStream in = new ZipInputStream(new FileInputStream(args[0]));
            ZipOutputStream out = new ZipOutputStream(new FileOutputStream(args[1]))
        ) {
            int n = 0;
            String[] names = {"First rectangle", "Oval μm", "Distance", "Point labels",
                              "Polygon", "Segmented", "Hole and island"};
            while (in.getNextEntry() != null) {
                Roi r = new RoiDecoder(in.readAllBytes(), "unnamed.roi").getRoi();
                check(r != null && names[n].equals(r.getName()), "region " + n);
                if (n == 0) {
                    check(r.getCPosition()==2 && r.getZPosition()==5 && r.getTPosition()==1, "CZT");
                    check(r.getGroup()==3, "group");
                }
                if (n == 1) check(r.getFloatBounds().getWidth()==20.25, "subpixel oval");
                if (n == 2) check(r.getStrokeWidth()==2.5 && r.getZPosition()==6, "line");
                if (n == 3) check(r.getFloatPolygon().npoints == 3, "points");
                if (n == 4) check(r.getFloatPolygon().xpoints[0] == 1.5, "subpixel polygon");
                if (n == 6) {
                    check(r instanceof ShapeRoi, "composite mask");
                    int[] rows = {0b111001, 0b101001, 0b111000};
                    for (int y=0;y<3;y++) for (int x=0;x<6;x++)
                        check(r.contains(x+4,y+12)==((rows[y]&(32>>x))!=0), "pixel " + x + " " + y);
                }
                out.putNextEntry(new ZipEntry((++n) + ".roi"));
                out.write(RoiEncoder.saveAsByteArray(r));
                out.closeEntry();
            }
            check(n==7,"missing regions");
            ShapeRoi compound = new ShapeRoi(new Roi(10,12,12,12));
            compound.not(new ShapeRoi(new Roi(13,15,6,6)));
            compound.or(new ShapeRoi(new Roi(30,18,3,2)));
            compound.setName("ImageJ composite");
            out.putNextEntry(new ZipEntry("compound.roi"));
            out.write(RoiEncoder.saveAsByteArray(compound));
            out.closeEntry();
        }
    }
}
