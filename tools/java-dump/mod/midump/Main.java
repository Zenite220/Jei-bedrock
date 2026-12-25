package midump;
import net.neoforged.neoforge.internal.*;
public class Main extends CommonModLoader {
  public static void main(String[] a) throws Exception {
    net.minecraft.SharedConstants.tryDetectVersion();
    net.minecraft.server.Bootstrap.bootStrap();
    begin(() -> {}, true);
    try { new Dump(null).run(); } catch(Throwable t){ t.printStackTrace(); }
    System.out.println("DONE"); System.out.flush(); Runtime.getRuntime().halt(0);
  }
}
