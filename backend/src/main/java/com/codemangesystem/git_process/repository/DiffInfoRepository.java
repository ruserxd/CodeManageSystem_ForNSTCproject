package com.codemangesystem.git_process.repository;

import com.codemangesystem.git_process.model.database.DiffInfo;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface DiffInfoRepository extends JpaRepository<DiffInfo, Long> {

  // 根據 methodId 獲取所有 DiffInfo
  @Query("SELECT d FROM DiffInfo d WHERE d.method.methodId = :methodId ORDER BY d.commitTime DESC")
  List<DiffInfo> findByMethodId(@Param("methodId") Long methodId);

  /**
   * 一次算出專案內每個方法的 DiffInfo 筆數（沒有 DiffInfo 的方法不會出現在結果中）
   */
  @Query("SELECT d.method.methodId AS methodId, COUNT(d) AS diffCount FROM DiffInfo d "
      + "WHERE d.method.files.project.projectId = :projectId GROUP BY d.method.methodId")
  List<MethodDiffCount> countDiffsByProjectId(@Param("projectId") Long projectId);

  interface MethodDiffCount {

    Long getMethodId();

    Long getDiffCount();
  }
}