package uz.walk.navigator;

import android.app.Activity;
import android.location.Criteria;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Bundle;
import android.view.WindowManager;

/** Навигатор в машине агента: пока он на экране, экран горит и спутники включены — кто бы ни был закрыт. */
public class Main extends Activity implements LocationListener {
  @Override
  protected void onResume() {
    super.onResume();
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    LocationManager phone = getSystemService(LocationManager.class);
    phone.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000, 0, this);
    // Так место спрашивается у служб Google — а круг сторожат они.
    Criteria exact = new Criteria();
    exact.setAccuracy(Criteria.ACCURACY_FINE);
    phone.requestLocationUpdates(1000, 0, exact, this, null);
  }

  @Override
  protected void onPause() {
    getSystemService(LocationManager.class).removeUpdates(this);
    super.onPause();
  }

  @Override
  public void onLocationChanged(Location at) {}

  // До Android 11 у этих трёх нет ответа по умолчанию: без них приложение закрылось бы.
  @Override
  public void onStatusChanged(String provider, int status, Bundle extras) {}

  @Override
  public void onProviderEnabled(String provider) {}

  @Override
  public void onProviderDisabled(String provider) {}
}
