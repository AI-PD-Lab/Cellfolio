/*
 * A one-job, headless adapter for the public ImageJ 1.x API. No file names,
 * macros, scripting engines, class names or command strings in the payload.
 * Optional Fiji adapters subclass this one, each with a separate class path.
 */
import ij.IJ;
import ij.ImagePlus;
import ij.ImageStack;
import ij.Prefs;
import ij.gui.Roi;
import ij.measure.Calibration;
import ij.measure.Measurements;
import ij.measure.ResultsTable;
import ij.plugin.ContrastEnhancer;
import ij.plugin.Filters3D;
import ij.plugin.GaussianBlur3D;
import ij.plugin.ZProjector;
import ij.plugin.filter.Analyzer;
import ij.plugin.filter.BackgroundSubtracter;
import ij.plugin.filter.Convolver;
import ij.plugin.filter.EDM;
import ij.plugin.filter.GaussianBlur;
import ij.plugin.filter.MaximumFinder;
import ij.plugin.filter.ParticleAnalyzer;
import ij.plugin.filter.RankFilters;
import ij.plugin.filter.ThresholdToSelection;
import ij.plugin.filter.UnsharpMask;
import ij.process.AutoThresholder;
import ij.process.BinaryProcessor;
import ij.process.ByteProcessor;
import ij.process.FloatProcessor;
import ij.process.ImageProcessor;
import ij.process.ShortProcessor;
import java.io.*;
import java.nio.ByteBuffer;

public class CellfolioIJ {
    static final int MAGIC = 0x43464a33;
    static final int MEASURES = Measurements.AREA | Measurements.MEAN | Measurements.STD_DEV
            | Measurements.MIN_MAX | Measurements.CENTROID | Measurements.CENTER_OF_MASS
            | Measurements.PERIMETER | Measurements.RECT | Measurements.ELLIPSE
            | Measurements.SHAPE_DESCRIPTORS | Measurements.FERET | Measurements.INTEGRATED_DENSITY
            | Measurements.MEDIAN | Measurements.SKEWNESS | Measurements.KURTOSIS | Measurements.AREA_FRACTION;
    int width, height, samples, depth;
    double[] p;
    Calibration calibration;
    Roi selection;
    ResultsTable table;
    int remainingCells = 750000;

    public static void main(String[] args) {
        run(new CellfolioIJ());
    }

    protected static void run(CellfolioIJ bridge) {
        try {
            // Reserve stdout for the binary reply, including when a plugin logs a message.
            DataOutputStream out = new DataOutputStream(new BufferedOutputStream(System.out, 65536));
            System.setOut(new PrintStream(new OutputStream() {
                public void write(int b) {}
                public void write(byte[] b, int off, int len) {}
            }));
            Prefs.setThreads(1);
            Prefs.blackBackground = true;
            bridge.process(new DataInputStream(new BufferedInputStream(System.in, 65536)), out);
            out.flush();
            System.exit(0);
        } catch (Throwable t) {
            System.err.println("CellfolioIJ: " + t.getClass().getSimpleName() + ": " + t.getMessage());
            System.exit(1);
        }
    }

    final void process(DataInputStream in, DataOutputStream out) throws Exception {
        if (in.readInt()!=MAGIC) throw new IOException("Wrong image protocol");
        String action = in.readUTF();
        width = in.readInt();
        height = in.readInt();
        int bits = in.readInt();
        depth = in.readInt();
        int stacks = in.readInt();
        if (width<1 || height<1 || width>32768 || height>32768 || depth<1 || depth>25000 ||
            stacks<1 || stacks>25000 || (long)width*height*depth*stacks>64000000L)
            throw new IOException("Image exceeds adapter limit");
        samples = width*height;
        int n = in.readInt();
        if (n<0 || n>1024) throw new IOException("Too many parameters");
        p = new double[n];
        for (int i=0; i<n; i++) p[i]=in.readDouble();
        calibration = new Calibration();
        calibration.pixelWidth = in.readDouble();
        calibration.pixelHeight = in.readDouble();
        calibration.pixelDepth = in.readDouble();
        calibration.setUnit("units");
        if (in.readBoolean()) {
            ImageProcessor mask = readPlane(in, 8);
            mask.setThreshold(255,255,ImageProcessor.NO_LUT_UPDATE);
            selection = new ThresholdToSelection().convert(mask);
            if (selection==null) throw new IllegalArgumentException("The selected area is empty");
        }
        out.writeInt(MAGIC);
        out.writeUTF(IJ.getVersion());
        out.writeInt(stacks);
        for (int i=0; i<stacks; i++) {
            ImageStack stack = new ImageStack(width, height);
            for (int z=0; z<depth; z++) stack.addSlice(null, readPlane(in, bits));
            ImagePlus image = new ImagePlus("Cellfolio", stack);
            image.setCalibration(calibration.copy());
            table = new ResultsTable();
            ImageStack processed = transform(action, image);
            out.writeInt(processed==null ? 0 : processed.getSize());
            if (processed!=null) {
                for (int j=1; j<=processed.getSize(); j++) writePlane(out, processed.getProcessor(j));
            }
            String[] keys = table.size()==0 ? new String[0] : table.getHeadings();
            remainingCells -= keys.length * table.size();
            if (remainingCells<0) throw new IllegalArgumentException("Too many measurements. Restrict the input");
            out.writeInt(keys.length);
            for (String key : keys) out.writeUTF(key);
            out.writeInt(table.size());
            for (int row=0; row<table.size(); row++) {
                for (String key : keys) out.writeDouble(table.getValue(key,row));
            }
            image.flush();
        }
    }

    ImageProcessor readPlane(DataInputStream in, int bits) throws IOException {
        if (bits!=8 && bits!=16 && bits!=32) throw new IOException("Unsupported plane depth");
        byte[] raw = new byte[samples*(bits/8)];
        in.readFully(raw);
        if (bits==8) return new ByteProcessor(width,height,raw,null);
        if (bits==16) {
            short[] values=new short[samples];
            ByteBuffer.wrap(raw).asShortBuffer().get(values);
            return new ShortProcessor(width,height,values,null);
        }
        float[] values=new float[samples];
        ByteBuffer.wrap(raw).asFloatBuffer().get(values);
        return new FloatProcessor(width,height,values);
    }

    void writePlane(DataOutputStream out, ImageProcessor plane) throws IOException {
        if (plane.getWidth()!=width || plane.getHeight()!=height) throw new IOException("Unexpected dimensions");
        Object pixels = plane.getPixels();
        int bits = plane.getBitDepth();
        out.writeInt(bits);
        if (bits==8) {
            out.write((byte[])pixels);
        } else {
            ByteBuffer raw = ByteBuffer.allocate(samples*(bits/8));
            if (bits==16) raw.asShortBuffer().put((short[])pixels);
            else if (bits==32) raw.asFloatBuffer().put((float[])pixels);
            else throw new IOException("Unexpected pixel depth");
            out.write(raw.array());
        }
    }

    protected ImageStack single(ImageProcessor plane) {
        if (plane==null) throw new IllegalArgumentException("No image was returned");
        ImageStack result=new ImageStack(width,height);
        result.addSlice(null,plane);
        return result;
    }

    protected boolean flag(int i) { return p[i]!=0; }
    protected int index(int i) { return (int)p[i]; }

    protected ImageStack transform(String action, ImagePlus image) {
        switch (action) {
            case "gaussian3d":
                GaussianBlur3D.blur(image, p[0], p[1], p[2]);
                return image.getStack();
            case "rank3d":
                int[] filters = {Filters3D.MEAN, Filters3D.MEDIAN, Filters3D.MIN,
                                 Filters3D.MAX, Filters3D.VAR, Filters3D.MAXLOCAL};
                return Filters3D.filter(image.getStack(),filters[index(0)],(float)p[1],(float)p[2],(float)p[3]);
            case "projection":
                String[] modes={"max","min","avg","sum","sd","median"};
                return ZProjector.run(image,modes[index(0)]).getStack();
        }
        ImageProcessor ip=image.getProcessor();
        ip.resetMinAndMax();
        switch (action) {
            case "gaussian":
                new GaussianBlur().blurGaussian(ip,p[0],p[1],p[2]);
                break;
            case "rank":
                int[] types={RankFilters.MEDIAN,RankFilters.MEAN,RankFilters.MIN,
                             RankFilters.MAX,RankFilters.VARIANCE,RankFilters.OPEN,RankFilters.CLOSE};
                new RankFilters().rank(ip,p[1],types[index(0)]);
                break;
            case "outliers":
                new RankFilters().rank(ip,p[0],RankFilters.OUTLIERS,
                     flag(1) ? RankFilters.DARK_OUTLIERS : RankFilters.BRIGHT_OUTLIERS, (float)p[2]);
                break;
            case "top_hat":
                ip.snapshot();
                new RankFilters().rank(ip,p[0],RankFilters.TOP_HAT,0,0f,flag(1),flag(2));
                break;
            case "unsharp":
                FloatProcessor fp=ip.convertToFloatProcessor();
                fp.snapshot();
                new UnsharpMask().sharpenFloat(fp,p[0],(float)p[1]);
                ip.setPixels(0,fp);
                break;
            case "rolling_ball":
                ip.snapshot();
                new BackgroundSubtracter().rollingBallBackground(ip,p[0],flag(1),flag(2),flag(3),flag(4),flag(5));
                break;
            case "edge":
                if (index(0)==0) ip.findEdges();
                else if (index(0)==1) ip.sharpen();
                else ip.smooth();
                break;
            case "kernel":
                float[] weights=new float[p.length-3];
                for (int i=0; i<weights.length; i++) weights[i]=(float)p[i+3];
                Convolver conv = new Convolver();
                conv.setNormalize(flag(0));
                if (!conv.convolve(ip,weights,index(1),index(2)))
                    throw new IllegalArgumentException("Convolution failed");
                break;
            case "equalize":
                new ContrastEnhancer().equalize(ip);
                break;
            case "normalize":
                ContrastEnhancer enhance=new ContrastEnhancer();
                enhance.setNormalize(true);
                enhance.stretchHistogram(ip,p[0]);
                break;
            case "auto_threshold":
                String[] methods={"Otsu","Default","Huang","Intermodes","IsoData","IJ_IsoData","Li",
                    "MaxEntropy","Mean","MinError","Minimum","Moments","Percentile","RenyiEntropy",
                    "Shanbhag","Triangle","Yen"};
                ip.setAutoThreshold(AutoThresholder.Method.valueOf(methods[index(0)]),!flag(1),ImageProcessor.NO_LUT_UPDATE);
                double low=ip.getMinThreshold(), high=ip.getMaxThreshold();
                if (low==ImageProcessor.NO_THRESHOLD) throw new IllegalArgumentException("No threshold found");
                byte[] mask=new byte[samples];
                int found=0;
                for (int i=0;i<samples;i++) {
                    double v=ip.getf(i);
                    if (v>=low && v<=high) {mask[i]=(byte)255;found++;}
                }
                table.incrementCounter();
                table.addValue("Lower",low);
                table.addValue("Upper",high);
                table.addValue("Foreground pixels",found);
                return single(new ByteProcessor(width,height,mask,null));
            case "maxima":
                int[] output={MaximumFinder.SINGLE_POINTS, MaximumFinder.IN_TOLERANCE, MaximumFinder.SEGMENTED};
                return single(new MaximumFinder().findMaxima(ip,p[0],flag(2),ImageProcessor.NO_THRESHOLD,output[index(1)],flag(3),false));
            case "measure":
                if (selection!=null) image.setRoi((Roi)selection.clone());
                new Analyzer(image, MEASURES, table).measure();
                return null;
            case "particles":
                if (selection!=null) image.setRoi((Roi)selection.clone());
                ip.setThreshold(255,255,ImageProcessor.NO_LUT_UPDATE);
                int flags=ParticleAnalyzer.SHOW_NONE;
                if (flag(4)) flags|=ParticleAnalyzer.EXCLUDE_EDGE_PARTICLES;
                if (flag(5)) flags|=ParticleAnalyzer.INCLUDE_HOLES;
                if (flag(6)) flags|=ParticleAnalyzer.FOUR_CONNECTED;
                ParticleAnalyzer analyzer=new ParticleAnalyzer(flags,MEASURES,table,p[0],p[1],p[2],p[3]);
                analyzer.setHideOutputImage(true);
                if (!analyzer.analyze(image)) throw new IllegalArgumentException("Particle measurement failed");
                return null;
            default:
                return single(binary(action,(ByteProcessor)ip));
        }
        return single(ip);
    }

    ImageProcessor binary(String action, ByteProcessor b) {
        switch (action) {
            case "edm":
                return new EDM().makeFloatEDM(b,0,flag(0));
            case "watershed":
                new EDM().toWatershed(b);
                return b;
            case "ultimate":
                FloatProcessor distances=new EDM().makeFloatEDM(b,0,flag(0));
                ByteProcessor peaks=new MaximumFinder().findMaxima(distances,.5,ImageProcessor.NO_THRESHOLD,
                    MaximumFinder.SINGLE_POINTS,false,true);
                for (int i=0; i<samples; i++) if (peaks.get(i)==0) distances.setf(i,0f);
                return distances;
            case "skeleton":
                BinaryProcessor binary=new BinaryProcessor(b);
                binary.skeletonize(255);
                return binary;
            case "outline":
                b.invert();
                b.outline();
                b.invert();
                return b;
            case "morphology":
                int first=index(0);
                for (int pass=0; pass<(first<2 ? 1 : 2); pass++) {
                    boolean erode=(first%2)==pass;
                    for (int i=0; i<index(1); i++) {
                        if (erode) b.erode(index(2),0);
                        else b.dilate(index(2),0);
                    }
                }
                return b;
            default:
                throw new IllegalArgumentException("Unknown operation");
        }
    }
}

